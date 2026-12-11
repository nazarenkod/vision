import React from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  LinearProgress,
  Skeleton,
  ToggleButton,
  Typography,
} from "@mui/material";
import { ArrowForward } from "@mui/icons-material";
import { useSnackbar } from "notistack";
import { radius, tokens, type } from "../theme";
import { useT } from "../i18n";
import type { MessageKey } from "../i18n";
import {
  useProjectFromAddress,
  useProjectState,
  useUserState,
} from "../contexts";
import { testVariationService } from "../services";
import {
  TransferBranches,
  TransferDecision,
  TransferPreview,
  TransferResult,
  TransferScreen,
} from "../types";
import {
  Decisions,
  canTransfer,
  decideOpenConflicts,
  inParts,
  isUnknownTarget,
  itemsToSend,
  keptCount,
  openConflicts,
  summarize,
  TransferSummary as Summary,
} from "../_helpers/baselineTransfer.helper";
import { BranchPicker } from "../components/BaselineTransfer/BranchPicker";
import { ConflictDialog } from "../components/BaselineTransfer/ConflictDialog";
import { ScreenPicture } from "../components/BaselineTransfer/ScreenPicture";
import { TransferSummary } from "../components/BaselineTransfer/TransferSummary";
import { DeviceTags } from "../components/DeviceTags";
import { SlidingToggleGroup } from "../components/motion/SlidingToggleGroup";
import { StatusPill, PillTone } from "../components/StatusPill";
import { routes } from "../constants";

const TONE: Record<TransferScreen["state"], PillTone> = {
  conflict: "failed",
  updated: "changed",
  new: "new",
};

/** Why a screen has its state, in the words of the target branch (REQ-083-32). */
function whyKey(screen: TransferScreen): MessageKey {
  if (screen.state === "new") return "transfer.why.new";
  if (screen.state === "updated") return "transfer.why.updated";
  if (!screen.changes.baseKnown) return "transfer.why.unknownBase";
  if (screen.changes.target.image) return "transfer.why.image";
  return "transfer.why.settings";
}

/** Moving accepted baselines from one branch into another (083). */
const BaselineTransferPage: React.FunctionComponent = () => {
  const { t } = useT();
  const { enqueueSnackbar } = useSnackbar();
  const navigate = useNavigate();
  const { projectId = "" } = useParams<{ projectId: string }>();
  useProjectFromAddress(projectId);
  const { projectList } = useProjectState();
  const { user } = useUserState();
  const mainBranch =
    projectList.find((project) => project.id === projectId)?.mainBranchName ??
    "";
  const [search, setSearch] = useSearchParams();
  const fromBranch = search.get("from") ?? "";
  const toBranch = search.get("to") ?? mainBranch;

  const [branches, setBranches] = React.useState<TransferBranches | null>(null);
  const [preview, setPreview] = React.useState<TransferPreview | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [decisions, setDecisions] = React.useState<Decisions>({});
  const [conflictIndex, setConflictIndex] = React.useState<number | null>(null);
  const [progress, setProgress] = React.useState<{
    done: number;
    total: number;
  } | null>(null);
  const [summary, setSummary] = React.useState<Summary | null>(null);
  const [reload, setReload] = React.useState(0);

  const setBranch = (key: "from" | "to", value: string) => {
    const next = new URLSearchParams(search);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearch(next, { replace: true });
  };

  React.useEffect(() => {
    if (!projectId) return;
    testVariationService
      .getTransferBranches(projectId)
      .then(setBranches)
      .catch((err) => enqueueSnackbar(String(err), { variant: "error" }));
  }, [projectId, enqueueSnackbar, reload]);

  const same = !!fromBranch && fromBranch === toBranch;
  React.useEffect(() => {
    setPreview(null);
    setSummary(null);
    setDecisions({});
    setFailed(false);
    if (!projectId || !fromBranch || !toBranch || same) return;
    let current = true;
    setLoading(true);
    testVariationService
      .getTransferPreview(projectId, fromBranch, toBranch)
      .then((next) => {
        if (!current) return;
        setPreview(next);
        // every screen is chosen: one button moves everything (REQ-083-07)
        setSelected(new Set(next.items.map((item) => item.sourceVariationId)));
      })
      .catch(() => current && setFailed(true))
      .finally(() => current && setLoading(false));
    return () => {
      current = false;
    };
  }, [projectId, fromBranch, toBranch, same, reload]);

  const items = React.useMemo(() => preview?.items ?? [], [preview]);
  const conflicts = items.filter((item) => item.state === "conflict");
  const count = (state: TransferScreen["state"]) =>
    items.filter((item) => item.state === state).length;
  const open = openConflicts(items, selected, decisions);
  const toSend = itemsToSend(items, selected, decisions);
  const running = progress !== null;
  const allChosen = items.length > 0 && selected.size === items.length;

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const decide = (id: string, decision: TransferDecision) =>
    setDecisions((prev) => ({ ...prev, [id]: decision }));

  const submit = async () => {
    // one run at a time: the button stays off while parts go (REQ-083-30)
    if (running || !canTransfer(items, selected, decisions)) return;
    const parts = inParts(toSend);
    const results: TransferResult[] = [];
    setProgress({ done: 0, total: toSend.length });
    try {
      for (const part of parts) {
        results.push(
          await testVariationService.transfer(
            projectId,
            fromBranch,
            toBranch,
            part,
          ),
        );
        setProgress((prev) =>
          prev ? { ...prev, done: prev.done + part.length } : prev,
        );
      }
    } catch (err) {
      enqueueSnackbar(String(err), { variant: "error" });
    } finally {
      setProgress(null);
    }
    if (results.length)
      setSummary(
        summarize(
          results,
          keptCount(items, selected, decisions),
          preview?.sameCount ?? 0,
        ),
      );
  };

  const header = (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2, mb: 3 }}>
      <Typography variant="h4" component="h1">
        {t("transfer.title")}
      </Typography>
      <Box
        sx={{
          display: "flex",
          alignItems: "flex-end",
          gap: 2,
          flexWrap: "wrap",
        }}
      >
        <BranchPicker
          id="transferFrom"
          label={t("transfer.from")}
          placeholder={t("transfer.pickSource")}
          value={fromBranch}
          onChange={(branch) => setBranch("from", branch)}
          mode="source"
          branches={branches}
          userId={user?.id}
        />
        <ArrowForward sx={{ color: tokens.textMuted, mb: 1.25 }} />
        <BranchPicker
          id="transferTo"
          label={t("transfer.to")}
          placeholder={t("transfer.pickTarget")}
          value={toBranch}
          onChange={(branch) => setBranch("to", branch)}
          mode="target"
          branches={branches}
          userId={user?.id}
        />
      </Box>
      {isUnknownTarget(toBranch, branches) && (
        <Alert severity="warning" data-testid="transferUnknownTarget">
          {t("transfer.unknownTarget", { branch: toBranch })}
        </Alert>
      )}
    </Box>
  );

  if (summary)
    return (
      <Box sx={{ px: 4, py: 3 }}>
        {header}
        <TransferSummary
          summary={summary}
          fromBranch={fromBranch}
          toBranch={toBranch}
          onBaselines={() =>
            navigate(`${routes.VARIATION_LIST_PAGE}/${projectId}`)
          }
          onAgain={() => setReload((n) => n + 1)}
        />
      </Box>
    );

  const body = () => {
    if (!fromBranch || !toBranch)
      return <Hint text={t("transfer.chooseBranches")} />;
    if (same) return <Hint text={t("transfer.sameBranch")} />;
    if (failed)
      return (
        <Alert severity="error" data-testid="transferLoadFailed">
          {t("transfer.loadFailed")}
        </Alert>
      );
    if (loading || !preview)
      return (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} variant="rounded" height={72} />
          ))}
        </Box>
      );
    if (!items.length)
      return (
        <Box
          data-testid="transferEmpty"
          sx={{
            border: `1px dashed ${tokens.border}`,
            borderRadius: radius.card,
            p: 4,
            textAlign: "center",
          }}
        >
          <Typography sx={{ fontSize: type.title, fontWeight: 600 }}>
            {t("transfer.empty", { from: fromBranch, to: toBranch })}
          </Typography>
          <Typography sx={{ fontSize: type.body, color: tokens.textMuted }}>
            {t("transfer.emptyHint", { from: fromBranch, to: toBranch })}
          </Typography>
        </Box>
      );
    return (
      <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <Box
          data-testid="transferCounts"
          sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}
        >
          {count("updated") > 0 && (
            <StatusPill
              tone="changed"
              label={t("transfer.count.updated", { count: count("updated") })}
            />
          )}
          {count("new") > 0 && (
            <StatusPill
              tone="new"
              label={t("transfer.count.new", { count: count("new") })}
            />
          )}
          {conflicts.length > 0 && (
            <StatusPill
              tone="failed"
              label={t("transfer.count.conflict", {
                count: conflicts.length,
              })}
            />
          )}
          {preview.sameCount > 0 && (
            <StatusPill
              tone="neutral"
              label={t("transfer.count.same", { count: preview.sameCount })}
            />
          )}
        </Box>
        {conflicts.length > 0 ? (
          <Alert
            severity="warning"
            data-testid="transferConflictsBanner"
            action={
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <Typography sx={{ fontSize: type.small }}>
                  {t("transfer.forAll")}
                </Typography>
                <Button
                  size="small"
                  variant="outlined"
                  data-testid="takeSourceForAll"
                  onClick={() =>
                    setDecisions(
                      decideOpenConflicts(items, decisions, "source"),
                    )
                  }
                >
                  {t("transfer.takeSource", { branch: fromBranch })}
                </Button>
                <Button
                  size="small"
                  variant="outlined"
                  data-testid="keepTargetForAll"
                  onClick={() =>
                    setDecisions(
                      decideOpenConflicts(items, decisions, "target"),
                    )
                  }
                >
                  {t("transfer.keepTarget", { branch: toBranch })}
                </Button>
              </Box>
            }
          >
            <Typography sx={{ fontSize: type.body, fontWeight: 600 }}>
              {t("transfer.conflictsBanner", {
                count: conflicts.length,
                branch: toBranch,
                source: fromBranch,
              })}
            </Typography>
            <Typography sx={{ fontSize: type.small }}>
              {t("transfer.conflictsHelp")}
            </Typography>
          </Alert>
        ) : (
          <Alert severity="success" data-testid="transferNoConflicts">
            {t("transfer.noConflicts", {
              branch: toBranch,
              source: fromBranch,
            })}
          </Alert>
        )}
        <Box
          role="table"
          data-testid="transferTable"
          sx={{
            border: `1px solid ${tokens.border}`,
            borderRadius: radius.card,
            bgcolor: tokens.surface,
            overflow: "hidden",
          }}
        >
          <Box
            role="row"
            sx={{
              display: "grid",
              gridTemplateColumns: COLUMNS,
              gap: 2,
              alignItems: "center",
              px: 2,
              py: 1,
              bgcolor: tokens.subtle,
              color: tokens.textMuted,
              fontSize: type.caption,
            }}
          >
            <Checkbox
              size="small"
              checked={allChosen}
              indeterminate={selected.size > 0 && !allChosen}
              onChange={() =>
                setSelected(
                  allChosen
                    ? new Set()
                    : new Set(items.map((item) => item.sourceVariationId)),
                )
              }
              inputProps={{ "aria-label": t("transfer.selectAll") }}
              data-testid="transferSelectAll"
            />
            <span role="columnheader">{t("transfer.col.check")}</span>
            <span role="columnheader">{fromBranch}</span>
            <span role="columnheader">
              {t("transfer.col.targetNow", { branch: toBranch })}
            </span>
            <span role="columnheader">{t("transfer.col.state")}</span>
            <span role="columnheader">{t("transfer.col.decision")}</span>
          </Box>
          {items.map((screen) => (
            <ScreenRow
              key={screen.sourceVariationId}
              screen={screen}
              checked={selected.has(screen.sourceVariationId)}
              onToggle={() => toggle(screen.sourceVariationId)}
              decision={decisions[screen.sourceVariationId]}
              onDecide={(decision) =>
                decide(screen.sourceVariationId, decision)
              }
              onCompare={() =>
                setConflictIndex(
                  conflicts.findIndex(
                    (c) => c.sourceVariationId === screen.sourceVariationId,
                  ),
                )
              }
              fromBranch={fromBranch}
              toBranch={toBranch}
            />
          ))}
        </Box>
        <Box
          data-testid="transferFooter"
          sx={{
            position: "sticky",
            bottom: 0,
            display: "flex",
            alignItems: "center",
            gap: 2,
            p: 2,
            bgcolor: tokens.surface,
            border: `1px solid ${tokens.border}`,
            borderRadius: radius.card,
          }}
        >
          <Box sx={{ flex: 1 }}>
            {running ? (
              <>
                <Typography sx={{ fontSize: type.small, mb: 0.5 }}>
                  {t("transfer.progress", progress)}
                </Typography>
                <LinearProgress
                  variant="determinate"
                  value={(progress.done / Math.max(1, progress.total)) * 100}
                />
              </>
            ) : (
              <Typography
                sx={{ fontSize: type.small, color: tokens.textSecondary }}
              >
                {open.length
                  ? t("transfer.decideMore", { count: open.length })
                  : t("transfer.selected", {
                      selected: selected.size,
                      total: items.length,
                    })}
              </Typography>
            )}
          </Box>
          <Button
            variant="contained"
            data-testid="transferSubmit"
            disabled={running || !canTransfer(items, selected, decisions)}
            onClick={submit}
          >
            {allChosen && toSend.length === items.length
              ? t("transfer.submitAll", {
                  count: toSend.length,
                  branch: toBranch,
                })
              : t("transfer.submit", {
                  count: toSend.length,
                  branch: toBranch,
                })}
          </Button>
        </Box>
        {conflictIndex !== null && conflictIndex >= 0 && (
          <ConflictDialog
            conflicts={conflicts}
            index={conflictIndex}
            onIndex={setConflictIndex}
            onClose={() => setConflictIndex(null)}
            decision={decisions[conflicts[conflictIndex]?.sourceVariationId]}
            onDecide={(decision) =>
              decide(conflicts[conflictIndex].sourceVariationId, decision)
            }
            fromBranch={fromBranch}
            toBranch={toBranch}
          />
        )}
      </Box>
    );
  };

  return (
    <Box sx={{ px: 4, py: 3 }}>
      {header}
      {body()}
    </Box>
  );
};

const COLUMNS =
  "40px minmax(180px, 1.4fr) 96px 96px 120px minmax(220px, 1.2fr)";

const Hint: React.FunctionComponent<{ text: string }> = ({ text }) => (
  <Typography
    data-testid="transferPageHint"
    sx={{ fontSize: type.body, color: tokens.textMuted }}
  >
    {text}
  </Typography>
);

const ScreenRow: React.FunctionComponent<{
  screen: TransferScreen;
  checked: boolean;
  onToggle: () => void;
  decision: TransferDecision | undefined;
  onDecide: (decision: TransferDecision) => void;
  onCompare: () => void;
  fromBranch: string;
  toBranch: string;
}> = ({
  screen,
  checked,
  onToggle,
  decision,
  onDecide,
  onCompare,
  fromBranch,
  toBranch,
}) => {
  const { t } = useT();
  const conflict = screen.state === "conflict";
  return (
    <Box
      role="row"
      data-testid="transferRow"
      data-state={screen.state}
      sx={{
        display: "grid",
        gridTemplateColumns: COLUMNS,
        gap: 2,
        alignItems: "center",
        px: 2,
        py: 1.25,
        borderTop: `1px solid ${tokens.border}`,
        ...(conflict && {
          boxShadow: `inset 3px 0 0 ${tokens.status.failed.bar}`,
        }),
      }}
    >
      <Checkbox
        size="small"
        checked={checked}
        onChange={onToggle}
        inputProps={{
          "aria-label": t("transfer.selectScreen", { name: screen.name }),
        }}
      />
      <Box sx={{ minWidth: 0 }}>
        <Typography
          sx={{ fontSize: type.body, fontWeight: 600 }}
          noWrap
          title={screen.name}
        >
          {screen.name}
        </Typography>
        <DeviceTags parts={screen} dense />
      </Box>
      <ScreenPicture
        name={screen.source.baselineName}
        alt={`${screen.name} · ${fromBranch}`}
        width={72}
        height={56}
        testId="transferSourcePicture"
      />
      <ScreenPicture
        name={screen.target?.baselineName}
        alt={`${screen.name} · ${toBranch}`}
        width={72}
        height={56}
        testId="transferTargetPicture"
      />
      <Box>
        <StatusPill
          tone={TONE[screen.state]}
          label={t(`transfer.state.${screen.state}`)}
        />
      </Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography
          sx={{
            fontSize: type.small,
            color: conflict ? tokens.status.failed.fg : tokens.textSecondary,
          }}
        >
          {t(whyKey(screen), { branch: toBranch, source: fromBranch })}
        </Typography>
        {conflict && (
          <Box sx={{ display: "flex", gap: 1, mt: 0.75, alignItems: "center" }}>
            <SlidingToggleGroup
              size="small"
              exclusive
              value={decision ?? null}
              onChange={(_e, value: TransferDecision | null) =>
                value && onDecide(value)
              }
            >
              <ToggleButton value="source" data-testid="rowTakeSource">
                {t("transfer.takeSource", { branch: fromBranch })}
              </ToggleButton>
              <ToggleButton value="target" data-testid="rowKeepTarget">
                {t("transfer.keepTarget", { branch: toBranch })}
              </ToggleButton>
            </SlidingToggleGroup>
            <Button size="small" onClick={onCompare} data-testid="rowCompare">
              {t("transfer.compare")}
            </Button>
          </Box>
        )}
      </Box>
    </Box>
  );
};

export default BaselineTransferPage;
