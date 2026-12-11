import React from "react";
import { Box, Button, Chip, Typography } from "@mui/material";
import { CheckCircleOutline } from "@mui/icons-material";
import { radius, tokens, type } from "../../theme";
import { useT } from "../../i18n";
import type { MessageKey } from "../../i18n";
import { TransferSummary as Summary } from "../../_helpers/baselineTransfer.helper";
import { DeviceTags } from "../DeviceTags";

const PARTS: MessageKey[] = [
  "transfer.done.part.picture",
  "transfer.done.part.uiTree",
  "transfer.done.part.areas",
  "transfer.done.part.comment",
  "transfer.done.part.feature",
];

const REASONS: Record<string, MessageKey> = {
  "missing-file": "transfer.done.reason.missing-file",
  "write-failed": "transfer.done.reason.write-failed",
  "not-found": "transfer.done.reason.not-found",
};

/** What the transfer did (REQ-083-23, 24): counts, then each screen that did not move and why. */
export const TransferSummary: React.FunctionComponent<{
  summary: Summary;
  fromBranch: string;
  toBranch: string;
  onBaselines: () => void;
  onAgain: () => void;
}> = ({ summary, fromBranch, toBranch, onBaselines, onAgain }) => {
  const { t, formatNumber } = useT();
  const tiles: [number, string, boolean][] = [
    [summary.transferred, t("transfer.done.transferred"), false],
    [summary.kept, t("transfer.done.kept", { branch: toBranch }), false],
    [summary.same, t("transfer.done.same"), false],
    [
      summary.failed.length,
      t("transfer.done.failed"),
      summary.failed.length > 0,
    ],
  ];
  if (summary.conflicts.length)
    tiles.push([summary.conflicts.length, t("transfer.done.conflicts"), true]);
  return (
    <Box
      data-testid="transferSummary"
      sx={{
        bgcolor: tokens.surface,
        border: `1px solid ${tokens.border}`,
        borderRadius: radius.card,
        p: 3,
        display: "flex",
        flexDirection: "column",
        gap: 2.5,
        maxWidth: 760,
      }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
        <CheckCircleOutline
          fontSize="large"
          sx={{ color: tokens.status.passed.fg }}
        />
        <Box>
          <Typography
            component="h2"
            sx={{ fontSize: type.section, fontWeight: 700 }}
          >
            {t("transfer.done.title")}
          </Typography>
          <Typography
            sx={{
              fontFamily: tokens.mono,
              fontSize: type.small,
              color: tokens.textMuted,
            }}
          >
            {`${fromBranch} → ${toBranch}`}
          </Typography>
        </Box>
      </Box>
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
          gap: 1.5,
        }}
      >
        {tiles.map(([count, label, bad]) => (
          <Box
            key={label}
            sx={{
              border: `1px solid ${bad ? tokens.status.failed.bar : tokens.border}`,
              borderRadius: radius.card,
              p: 2,
            }}
          >
            <Typography
              sx={{
                fontSize: type.page,
                fontWeight: 700,
                fontVariantNumeric: "tabular-nums",
                color: bad ? tokens.status.failed.fg : tokens.text,
              }}
            >
              {formatNumber(count)}
            </Typography>
            <Typography
              sx={{ fontSize: type.small, color: tokens.textSecondary }}
            >
              {label}
            </Typography>
          </Box>
        ))}
      </Box>
      {summary.failed.map((screen) => (
        <Box
          key={screen.sourceVariationId}
          data-testid="transferFailed"
          sx={{
            border: `1px solid ${tokens.status.failed.bar}`,
            borderRadius: radius.card,
            p: 1.5,
          }}
        >
          <Box
            sx={{
              display: "flex",
              gap: 1,
              alignItems: "center",
              flexWrap: "wrap",
            }}
          >
            <Typography sx={{ fontWeight: 600, fontSize: type.body }}>
              {screen.name || screen.sourceVariationId}
            </Typography>
            <DeviceTags parts={screen} dense />
          </Box>
          <Typography
            sx={{ fontSize: type.small, color: tokens.status.failed.fg }}
          >
            {t(REASONS[screen.reason] ?? "transfer.done.reason.write-failed", {
              branch: toBranch,
            })}
          </Typography>
        </Box>
      ))}
      <Box>
        <Typography
          sx={{
            fontSize: type.small,
            fontWeight: 600,
            color: tokens.textSecondary,
            mb: 1,
          }}
        >
          {t("transfer.done.whatMoved")}
        </Typography>
        <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
          {PARTS.map((part) => (
            <Chip
              key={part}
              size="small"
              label={t(part)}
              sx={{ bgcolor: tokens.brandSoft, color: tokens.brandDark }}
            />
          ))}
        </Box>
      </Box>
      <Box sx={{ display: "flex", gap: 1.5 }}>
        <Button
          variant="contained"
          onClick={onBaselines}
          data-testid="transferToBaselines"
        >
          {t("transfer.done.toBaselines", { branch: toBranch })}
        </Button>
        <Button variant="outlined" onClick={onAgain}>
          {t("transfer.done.again")}
        </Button>
      </Box>
    </Box>
  );
};
