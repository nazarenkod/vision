import React from "react";
import {
  Box,
  ButtonBase,
  Chip,
  InputAdornment,
  Link as MuiLink,
  Popover,
  TextField,
} from "@mui/material";
import { ArrowDropDown, Search } from "@mui/icons-material";
import { radius, tokens, type } from "../../theme";
import { useT } from "../../i18n";
import { SourceBranch, TransferBranches } from "../../types";
import { filterSources } from "../../_helpers/baselineTransfer.helper";

interface Props {
  id: string;
  label: string;
  placeholder: string;
  value: string;
  onChange: (branch: string) => void;
  mode: "source" | "target";
  branches: TransferBranches | null;
  userId?: string | null;
}

/** How many branches a search shows before it asks for more letters. */
const SEARCH_LIMIT = 12;

/**
 * Choosing a branch among hundreds (REQ-083-33…37): sources that still have
 * baselines to move, newest first; targets with the main branch and the
 * branches used before pinned, any other one by search.
 */
export const BranchPicker: React.FunctionComponent<Props> = ({
  id,
  label,
  placeholder,
  value,
  onChange,
  mode,
  branches,
  userId,
}) => {
  const { t } = useT();
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const [query, setQuery] = React.useState("");
  const [mine, setMine] = React.useState(false);
  const [recent, setRecent] = React.useState(false);
  const [showOthers, setShowOthers] = React.useState(false);

  const pick = (branch: string) => {
    onChange(branch);
    setAnchor(null);
    setQuery("");
  };

  return (
    <Box sx={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
      <Box
        component="span"
        id={`${id}-label`}
        sx={{ mb: 0.75, fontSize: type.small, fontWeight: 600 }}
      >
        {label}
      </Box>
      <ButtonBase
        id={id}
        data-testid={id}
        aria-labelledby={`${id}-label`}
        aria-haspopup="dialog"
        aria-expanded={!!anchor}
        onClick={(event) => setAnchor(event.currentTarget)}
        sx={{
          width: { xs: "100%", md: mode === "source" ? 420 : 340 },
          height: 40,
          px: 1.5,
          justifyContent: "space-between",
          border: `1px solid ${anchor ? tokens.brand : tokens.borderStrong}`,
          borderRadius: radius.control,
          bgcolor: tokens.surface,
          fontFamily: value ? tokens.mono : undefined,
          fontSize: type.small,
          color: value ? tokens.text : tokens.textMuted,
        }}
      >
        <Box
          component="span"
          sx={{
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {value || placeholder}
        </Box>
        <ArrowDropDown sx={{ color: tokens.textMuted }} />
      </ButtonBase>
      <Popover
        open={!!anchor}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        slotProps={{
          paper: {
            "data-testid": `${id}-list`,
            sx: {
              width: mode === "source" ? 520 : 420,
              maxWidth: "95vw",
              mt: 0.5,
            },
          } as object,
        }}
      >
        <Box
          sx={{
            p: 1.5,
            display: "flex",
            flexDirection: "column",
            gap: 1,
            borderBottom: `1px solid ${tokens.border}`,
          }}
        >
          <TextField
            size="small"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t(
              mode === "source" ? "transfer.search" : "transfer.searchTarget",
            )}
            inputProps={{
              "aria-label": t(
                mode === "source" ? "transfer.search" : "transfer.searchTarget",
              ),
              "data-testid": `${id}-search`,
            }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <Search fontSize="small" />
                </InputAdornment>
              ),
            }}
          />
          {mode === "source" && (
            <Box sx={{ display: "flex", gap: 1 }}>
              <Chip
                size="small"
                label={t("transfer.filterMine")}
                color={mine ? "primary" : "default"}
                variant={mine ? "filled" : "outlined"}
                onClick={() => setMine(!mine)}
                aria-pressed={mine}
              />
              <Chip
                size="small"
                label={t("transfer.filterRecent")}
                color={recent ? "primary" : "default"}
                variant={recent ? "filled" : "outlined"}
                onClick={() => setRecent(!recent)}
                aria-pressed={recent}
              />
            </Box>
          )}
        </Box>
        <Box sx={{ maxHeight: 420, overflowY: "auto" }}>
          {mode === "source" ? (
            <SourceList
              branches={branches}
              filter={{ query, mine, recent, userId }}
              showOthers={showOthers || !!query}
              onShowOthers={() => setShowOthers(true)}
              value={value}
              onPick={pick}
            />
          ) : (
            <TargetList
              branches={branches}
              query={query}
              value={value}
              onPick={pick}
            />
          )}
        </Box>
      </Popover>
    </Box>
  );
};

const Group: React.FunctionComponent<{ children: React.ReactNode }> = ({
  children,
}) => (
  <Box
    sx={{
      px: 1.75,
      pt: 1.25,
      pb: 0.5,
      fontSize: type.caption,
      fontWeight: 700,
      letterSpacing: "0.04em",
      textTransform: "uppercase",
      color: tokens.textMuted,
    }}
  >
    {children}
  </Box>
);

const Row: React.FunctionComponent<{
  branch: string;
  meta?: React.ReactNode;
  aside?: React.ReactNode;
  selected: boolean;
  onPick: () => void;
}> = ({ branch, meta, aside, selected, onPick }) => (
  <ButtonBase
    onClick={onPick}
    data-testid="branchOption"
    aria-current={selected || undefined}
    sx={{
      width: "100%",
      display: "flex",
      alignItems: "center",
      gap: 1.5,
      px: 1.75,
      py: 1,
      textAlign: "left",
      bgcolor: selected ? tokens.brandSoft : "transparent",
      "&:hover": { bgcolor: selected ? tokens.brandSoft : tokens.subtle },
    }}
  >
    <Box
      sx={{
        flex: 1,
        minWidth: 0,
        display: "flex",
        flexDirection: "column",
        gap: 0.25,
      }}
    >
      <Box
        component="span"
        sx={{
          fontFamily: tokens.mono,
          fontSize: type.small,
          fontWeight: 500,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {branch}
      </Box>
      {meta && (
        <Box
          component="span"
          sx={{ fontSize: type.caption, color: tokens.textMuted }}
        >
          {meta}
        </Box>
      )}
    </Box>
    {aside}
  </ButtonBase>
);

const SourceList: React.FunctionComponent<{
  branches: TransferBranches | null;
  filter: {
    query: string;
    mine: boolean;
    recent: boolean;
    userId?: string | null;
  };
  showOthers: boolean;
  onShowOthers: () => void;
  value: string;
  onPick: (branch: string) => void;
}> = ({ branches, filter, showOthers, onShowOthers, value, onPick }) => {
  const { t, formatDate } = useT();
  if (!branches) return null;
  const pending = filterSources(branches.sources.pending, filter);
  const others = filterSources(branches.sources.others, filter);
  const meta = (branch: SourceBranch) =>
    [
      formatDate(branch.lastChangeAt, {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }),
      branch.lastChangeBy,
      branch.features.join(", "),
    ]
      .filter(Boolean)
      .join(" · ");
  const row = (branch: SourceBranch) => (
    <Row
      key={branch.branchName}
      branch={branch.branchName}
      meta={meta(branch)}
      selected={branch.branchName === value}
      onPick={() => onPick(branch.branchName)}
      aside={
        branch.pendingCount > 0 && (
          <Box
            component="span"
            sx={{
              px: 1,
              py: 0.25,
              borderRadius: radius.pill,
              bgcolor: tokens.status.changed.bg,
              color: tokens.status.changed.fg,
              fontSize: type.caption,
              fontWeight: 600,
              whiteSpace: "nowrap",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {t("transfer.pendingCount", { count: branch.pendingCount })}
          </Box>
        )
      }
    />
  );
  return (
    <>
      <Group>{t("transfer.groupPending", { count: pending.length })}</Group>
      {pending.map(row)}
      {!pending.length && (
        <Box
          sx={{
            px: 1.75,
            py: 1,
            fontSize: type.small,
            color: tokens.textMuted,
          }}
        >
          {t("transfer.noBranches")}
        </Box>
      )}
      {showOthers && others.length > 0 && (
        <>
          <Group>{t("transfer.groupOthers")}</Group>
          {others.map(row)}
        </>
      )}
      <Box
        sx={{
          borderTop: `1px solid ${tokens.border}`,
          px: 1.75,
          py: 1.25,
          display: "flex",
          flexDirection: "column",
          gap: 0.5,
          fontSize: type.caption,
          color: tokens.textMuted,
        }}
      >
        {!showOthers && branches.sources.others.length > 0 && (
          <MuiLink
            component="button"
            type="button"
            onClick={onShowOthers}
            sx={{ alignSelf: "flex-start", fontWeight: 600 }}
          >
            {t("transfer.showOthers", {
              count: branches.sources.others.length,
            })}
          </MuiLink>
        )}
        {branches.sources.withoutBaselines > 0 && (
          <span>
            {t("transfer.withoutBaselines", {
              count: branches.sources.withoutBaselines,
            })}
          </span>
        )}
      </Box>
    </>
  );
};

const TargetList: React.FunctionComponent<{
  branches: TransferBranches | null;
  query: string;
  value: string;
  onPick: (branch: string) => void;
}> = ({ branches, query, value, onPick }) => {
  const { t } = useT();
  const needle = query.trim();
  const found = React.useMemo(
    () =>
      needle && branches
        ? branches.targets.all
            .filter((name) => name.toLowerCase().includes(needle.toLowerCase()))
            .slice(0, SEARCH_LIMIT)
        : [],
    [branches, needle],
  );
  if (!branches) return null;
  return (
    <>
      {!needle && (
        <>
          <Group>{t("transfer.groupMain")}</Group>
          {branches.targets.pinned.map((target) => (
            <Row
              key={target.branchName}
              branch={target.branchName}
              selected={target.branchName === value}
              onPick={() => onPick(target.branchName)}
              aside={
                <Box
                  component="span"
                  sx={{
                    fontSize: type.caption,
                    color: tokens.textMuted,
                    whiteSpace: "nowrap",
                  }}
                >
                  {target.main
                    ? t("transfer.mainBranch")
                    : t("transfer.movedInto", {
                        count: target.transferredBranches,
                      })}
                </Box>
              }
            />
          ))}
        </>
      )}
      {found.map((name) => (
        <Row
          key={name}
          branch={name}
          selected={name === value}
          onPick={() => onPick(name)}
        />
      ))}
      {needle && !branches.targets.all.includes(needle) && (
        <Row
          branch={t("transfer.typedBranch", { branch: needle })}
          selected={false}
          onPick={() => onPick(needle)}
        />
      )}
    </>
  );
};
