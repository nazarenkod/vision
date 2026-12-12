import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Role, TestStatus } from '@prisma/client';
import { randomUUID } from 'crypto';
import { readFileSync } from 'fs';
import { gzipSync } from 'zlib';
import { TEST_PROJECT } from '../src/_data_';
import { AppModule } from '../src/app.module';
import { ProjectAccessService } from '../src/projects/project-access.service';
import { ProjectsService } from '../src/projects/projects.service';
import { globalPipes } from '../src/shared/strip-unknown-fields.pipe';
import { UsersService } from '../src/users/users.service';
import { haveUserLogged, requestWithApiKey, requestWithAuth } from './preconditions';

/*
 * Debugging a check through the CLI's MCP server (084): what came, what the
 * baseline holds and its history, read with an API key on a real database.
 */

type Logged = Awaited<ReturnType<typeof haveUserLogged>>;

const image = readFileSync('./test/image.png');
const edited = readFileSync('./test/image_edited.png');
const tree = (title: string) =>
  gzipSync(
    Buffer.from(
      `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation="0" width="1080" height="2400">` +
        `<android.widget.FrameLayout class="android.widget.FrameLayout" resource-id="com.bank.app:id/root" displayed="true" bounds="[0,0][1080,2400]">` +
        `<android.widget.TextView class="android.widget.TextView" resource-id="com.bank.app:id/title" text="${title}" displayed="true" bounds="[0,100][1080,200]"/>` +
        `</android.widget.FrameLayout></hierarchy>`
    )
  ).toString('base64');

describe('Debug through MCP (084)', () => {
  let app: INestApplication;
  let usersService: UsersService;
  let projectsService: ProjectsService;
  let access: ProjectAccessService;
  const cleanup: Array<() => Promise<unknown>> = [];

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(...globalPipes());
    usersService = moduleFixture.get(UsersService);
    projectsService = moduleFixture.get(ProjectsService);
    access = moduleFixture.get(ProjectAccessService);
    await app.init();
  });

  afterEach(async () => {
    while (cleanup.length) await cleanup.pop()!().catch(() => undefined);
  });

  afterAll(async () => {
    await app.close();
  });

  const user = async (role: Role) => {
    const logged = await haveUserLogged(usersService, role);
    cleanup.push(() => usersService.delete(logged.id));
    return logged;
  };
  const project = async (members: Logged[]) => {
    const created = await projectsService.create({ ...TEST_PROJECT, name: `Debug e2e ${randomUUID()}` } as never);
    cleanup.push(() => projectsService.remove(created.id));
    for (const member of members) await access.grant(created.id, member.id);
    return created;
  };
  const snapshot = async (key: string, projectId: string, file: Buffer, title: string) => {
    const build = await requestWithApiKey(app, 'post', '/builds', key)
      .send({ project: projectId, branchName: 'master' })
      .expect(201);
    const run = await requestWithApiKey(app, 'post', '/test-runs/multipart', key)
      .attach('image', file, 'screen.png')
      .field('name', 'Payment')
      .field('buildId', build.body.id)
      .field('projectId', projectId)
      .field('branchName', 'master')
      .field('device', 'Pixel 7')
      .field('os', 'Android 14')
      .field('uiTree', tree(title))
      .field('uiTreeFormat', 'appium-android')
      .expect(201);
    return run.body as { id: string; testVariationId: string; status: string };
  };

  it('reads a run, baseline and history with an API key', async () => {
    const anna = await user('editor');
    const team = await project([anna]);
    const first = await snapshot(anna.apiKey, team.id, image, 'Pay');
    await requestWithAuth(app, 'post', '/test-runs/approve?merge=false', anna.token).send([first.id]).expect(201);
    const second = await snapshot(anna.apiKey, team.id, edited, 'Pay now');
    // approved and undone: the history keeps a trace of it (REQ-084-10)
    const decided = await requestWithAuth(app, 'post', '/test-runs/approve?merge=false', anna.token)
      .send([second.id])
      .expect(201);
    await requestWithAuth(app, 'post', `/test-runs/undo/${decided.body.decisionId}`, anna.token).expect(201);

    const run = await requestWithApiKey(app, 'get', `/debug/runs/${second.id}`, anna.apiKey).expect(200);
    expect(run.body).toMatchObject({
      name: 'Payment',
      device: 'Pixel 7',
      os: 'Android 14',
      status: TestStatus.unresolved,
      hasUiTree: true,
      hasBaselineUiTree: true,
      structure: { changes: [expect.objectContaining({ kind: 'text', before: 'Pay', after: 'Pay now' })] },
    });
    expect(run.body.diffPercent).toBeGreaterThan(0);
    // the pictures come signed, for the CLI to fetch (043)
    expect(Object.keys(run.body.fileSignatures)).toEqual(
      expect.arrayContaining([run.body.imageName, run.body.baselineName])
    );

    const variation = second.testVariationId;
    const baseline = await requestWithApiKey(app, 'get', `/debug/variations/${variation}/baseline`, anna.apiKey).expect(
      200
    );
    expect(baseline.body).toMatchObject({
      hasBaseline: true,
      version: { kind: 'approved', current: true, run: { id: first.id }, by: { id: anna.id } },
    });
    expect(baseline.body.version.baselineId).toBe(run.body.baselineVersionId);

    const history = await requestWithApiKey(app, 'get', `/debug/variations/${variation}/history`, anna.apiKey).expect(
      200
    );
    expect(history.body.entries.map((e: { kind: string }) => e.kind)).toEqual(['undone', 'approved']);
    expect(history.body.entries[0]).toMatchObject({ run: { id: second.id }, by: { id: anna.id }, current: false });
    expect(JSON.stringify(history.body)).not.toContain(anna.email);

    const changes = await requestWithApiKey(app, 'get', `/debug/runs/${second.id}/tree`, anna.apiKey).expect(200);
    expect(changes.body).toMatchObject({ present: true, changes: [expect.objectContaining({ kind: 'text' })] });
    expect(changes.body.nodes).toBeUndefined();

    const found = await requestWithApiKey(app, 'get', '/debug/find?name=paym', anna.apiKey).expect(200);
    expect(found.body.checks).toEqual([expect.objectContaining({ variationId: variation, hasBaseline: true })]);
  });

  it('refuses a project the key owner has no access to', async () => {
    const anna = await user('editor');
    const bob = await user('editor');
    const team = await project([anna]);
    const run = await snapshot(anna.apiKey, team.id, image, 'Pay');

    await requestWithApiKey(app, 'get', `/debug/runs/${run.id}`, bob.apiKey).expect(404);
    await requestWithApiKey(app, 'get', `/debug/variations/${run.testVariationId}/history`, bob.apiKey).expect(404);
    await requestWithApiKey(app, 'get', `/debug/variations/${run.testVariationId}/baseline`, bob.apiKey).expect(404);
    const found = await requestWithApiKey(app, 'get', '/debug/find?name=Payment', bob.apiKey).expect(200);
    expect(found.body.checks.filter((c: { project: { id: string } }) => c.project.id === team.id)).toEqual([]);
    await requestWithApiKey(app, 'get', `/debug/runs/${run.id}`, 'not-a-key').expect(403);
  });
});
