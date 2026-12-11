import { expect } from "@playwright/test";
import { test } from "fixtures";
import {
  mockGetProjects,
  mockGetTestVariations,
  mockImage,
  mockTransfer,
  mockTransferBranches,
  mockTransferPreview,
} from "utils/mocks";
import {
  TEST_PROJECT,
  TEST_VARIATION_ONE,
  TEST_VARIATION_TWO,
} from "~client/_test/test.data.helper";
import type {
  TransferBranches,
  TransferPreview,
  TransferScreen,
} from "~client/types";

const FEATURE = "feature/login";
const MAIN = TEST_PROJECT.mainBranchName;

const BRANCHES: TransferBranches = {
  sources: {
    pending: [
      {
        branchName: FEATURE,
        pendingCount: 2,
        screens: 2,
        lastChangeAt: new Date().toISOString(),
        lastChangeBy: "fname lname",
        lastChangeById: null,
        features: ["Login"],
      },
    ],
    others: [],
    withoutBaselines: 0,
  },
  targets: {
    pinned: [{ branchName: MAIN, main: true, transferredBranches: 0 }],
    all: [MAIN, FEATURE],
  },
};

const screen = (over: Partial<TransferScreen>): TransferScreen => ({
  sourceVariationId: "00000000-0000-4000-8000-000000000001",
  name: "login",
  browser: "",
  device: "PIXEL_4",
  os: "Android 14",
  viewport: "",
  customTags: "",
  featureName: "Login",
  state: "updated",
  fingerprint: "fp-1",
  changes: {
    baseKnown: true,
    target: { image: false, ignoreAreas: false, comment: false },
    source: { ignoreAreas: false, comment: false },
  },
  source: { baselineName: "baseline1.png", ignoreAreas: null, comment: null },
  target: { baselineName: "baseline2.png", branchName: MAIN, updatedAt: "" },
  base: { baselineName: "baseline2.png", branchName: MAIN },
  ...over,
});

const UPDATED = screen({});
const CONFLICT = screen({
  sourceVariationId: "00000000-0000-4000-8000-000000000002",
  name: "settings",
  state: "conflict",
  fingerprint: "fp-2",
  changes: {
    baseKnown: true,
    target: { image: true, ignoreAreas: false, comment: false },
    source: { ignoreAreas: false, comment: false },
  },
  target: { baselineName: "image.png", branchName: MAIN, updatedAt: "" },
});

const preview = (items: TransferScreen[]): TransferPreview => ({
  fromBranch: FEATURE,
  toBranch: MAIN,
  targetExists: true,
  items,
  sameCount: 0,
});

test.beforeEach(async ({ page }) => {
  await mockGetProjects(page, [TEST_PROJECT]);
  await mockGetTestVariations(page, TEST_PROJECT.id, [
    TEST_VARIATION_ONE,
    TEST_VARIATION_TWO,
  ]);
  await mockTransferBranches(page, BRANCHES);
  for (const image of ["baseline1.png", "baseline2.png", "image.png"]) {
    await mockImage(page, image);
  }
});

test("opens the transfer page from the baselines page", async ({
  openTestVariationListPage,
  page,
}) => {
  await mockTransferPreview(page, preview([UPDATED]));
  const listPage = await openTestVariationListPage(TEST_PROJECT.id);

  await listPage.transferButton.click();

  await expect(page).toHaveURL(`/variations/${TEST_PROJECT.id}/transfer`);
  await expect(
    page.getByRole("heading", { name: "Move baselines between branches" }),
  ).toBeVisible();
  // the target starts as the project's main branch
  await expect(page.getByTestId("transferTo")).toContainText(MAIN);

  await page.getByTestId("transferFrom").click();
  await page
    .getByTestId("transferFrom-list")
    .getByTestId("branchOption")
    .filter({ hasText: FEATURE })
    .click();
  await expect(page).toHaveURL(/from=feature%2Flogin/);
  await expect(page.getByTestId("transferRow")).toHaveCount(1);
});

test("shows the source and the target picture of every screen", async ({
  page,
  authUser,
}) => {
  void authUser;
  await mockTransferPreview(page, preview([UPDATED]));
  let sent: unknown;
  await page.route(
    (url) => url.pathname === "/test-variations/transfer",
    (route) => {
      sent = route.request().postDataJSON();
      return route.fulfill({
        body: JSON.stringify({
          transferred: 1,
          same: 0,
          conflicts: [],
          failed: [],
        }),
      });
    },
  );
  await page.goto(
    `/variations/${TEST_PROJECT.id}/transfer?from=${encodeURIComponent(FEATURE)}`,
  );

  const row = page.getByTestId("transferRow");
  await expect(
    row.getByTestId("transferSourcePicture").locator("img"),
  ).toHaveAttribute("src", /baseline1\.png/);
  await expect(
    row.getByTestId("transferTargetPicture").locator("img"),
  ).toHaveAttribute("src", /baseline2\.png/);
  await expect(page.getByTestId("transferNoConflicts")).toBeVisible();

  await page.getByTestId("transferSubmit").click();

  await expect(page.getByTestId("transferSummary")).toBeVisible();
  expect(sent).toEqual({
    projectId: TEST_PROJECT.id,
    fromBranch: FEATURE,
    toBranch: MAIN,
    items: [
      { sourceVariationId: UPDATED.sourceVariationId, fingerprint: "fp-1" },
    ],
  });
});

test("shows base, target and source in the conflict", async ({
  page,
  authUser,
}) => {
  void authUser;
  await mockTransferPreview(page, preview([CONFLICT, UPDATED]));
  await mockTransfer(page, {
    transferred: 2,
    same: 0,
    conflicts: [],
    failed: [],
  });
  await page.goto(
    `/variations/${TEST_PROJECT.id}/transfer?from=${encodeURIComponent(FEATURE)}`,
  );

  await expect(page.getByTestId("transferConflictsBanner")).toBeVisible();
  // the transfer waits until the conflict is decided
  await expect(page.getByTestId("transferSubmit")).toBeDisabled();

  await page
    .getByTestId("transferRow")
    .filter({ hasText: "settings" })
    .getByTestId("rowCompare")
    .click();
  const dialog = page.getByTestId("conflictDialog");
  await expect(
    dialog.getByTestId("conflictBase").locator("img"),
  ).toHaveAttribute("src", /baseline2\.png/);
  await expect(
    dialog.getByTestId("conflictTarget").locator("img"),
  ).toHaveAttribute("src", /image\.png/);
  await expect(
    dialog.getByTestId("conflictSource").locator("img"),
  ).toHaveAttribute("src", /baseline1\.png/);

  await dialog.getByTestId("decide-source").click();
  await page.keyboard.press("Escape");

  await expect(page.getByTestId("transferSubmit")).toBeEnabled();
});

test("names the filtered branch on the baselines page button", async ({
  openTestVariationListPage,
  page,
}) => {
  const listPage = await openTestVariationListPage(TEST_PROJECT.id);
  await expect(listPage.transferButton).toHaveText("Move baselines…");

  await page.getByTestId("filtersButton").click();
  await page.getByLabel("Branch", { exact: true }).click();
  await page
    .getByRole("option", { name: TEST_VARIATION_ONE.branchName, exact: true })
    .click();

  await expect(listPage.transferButton).toHaveText(
    `Move from ${TEST_VARIATION_ONE.branchName}…`,
  );
  await page.keyboard.press("Escape");
  await listPage.transferButton.click();
  await expect(page).toHaveURL(
    `/variations/${TEST_PROJECT.id}/transfer?from=${encodeURIComponent(
      TEST_VARIATION_ONE.branchName,
    ).replace(/%20/g, "+")}`,
  );
});
