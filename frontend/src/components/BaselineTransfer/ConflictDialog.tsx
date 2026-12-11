import React from "react";
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  Radio,
  RadioGroup,
  Typography,
} from "@mui/material";
import { Close } from "@mui/icons-material";
import { radius, tokens, type } from "../../theme";
import { useT } from "../../i18n";
import { TransferDecision, TransferScreen } from "../../types";
import { DeviceTags } from "../DeviceTags";
import { StatusPill } from "../StatusPill";
import { ScreenPicture } from "./ScreenPicture";

interface Props {
  conflicts: TransferScreen[];
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
  decision: TransferDecision | undefined;
  onDecide: (decision: TransferDecision) => void;
  fromBranch: string;
  toBranch: string;
}

type Change = boolean | null;

/**
 * One conflict as in git (REQ-083-16, 17, 32): the common base, the target now
 * and the source side by side, what changed in each, and the two choices, none
 * picked beforehand.
 */
export const ConflictDialog: React.FunctionComponent<Props> = ({
  conflicts,
  index,
  onIndex,
  onClose,
  decision,
  onDecide,
  fromBranch,
  toBranch,
}) => {
  const { t } = useT();
  const screen = conflicts[index];
  if (!screen) return null;
  const known = screen.changes.baseKnown;
  const unknown = (value: boolean): Change => (known ? value : null);
  const columns: {
    title: string;
    sub: string;
    picture: string | null | undefined;
    changes: [string, Change][] | null;
    testId: string;
  }[] = [
    {
      title: t("transfer.conflict.base"),
      sub: screen.base
        ? t("transfer.conflict.baseSub", {
            branch: screen.base.branchName,
            source: fromBranch,
          })
        : t("transfer.conflict.baseUnknown"),
      picture: screen.base?.baselineName,
      changes: null,
      testId: "conflictBase",
    },
    {
      title: t("transfer.col.targetNow", { branch: toBranch }),
      sub: screen.target?.branchName ?? toBranch,
      picture: screen.target?.baselineName,
      changes: [
        [t("transfer.conflict.picture"), unknown(screen.changes.target.image)],
        [
          t("transfer.conflict.areas"),
          unknown(screen.changes.target.ignoreAreas),
        ],
        [
          t("transfer.conflict.comment"),
          unknown(screen.changes.target.comment),
        ],
      ],
      testId: "conflictTarget",
    },
    {
      title: fromBranch,
      sub: screen.featureName ?? "",
      picture: screen.source.baselineName,
      changes: [
        [t("transfer.conflict.picture"), true],
        [
          t("transfer.conflict.areas"),
          unknown(screen.changes.source.ignoreAreas),
        ],
        [
          t("transfer.conflict.comment"),
          unknown(screen.changes.source.comment),
        ],
      ],
      testId: "conflictSource",
    },
  ];

  return (
    <Dialog
      open
      onClose={onClose}
      maxWidth="lg"
      fullWidth
      data-testid="conflictDialog"
    >
      <DialogTitle
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1.5,
          flexWrap: "wrap",
        }}
      >
        <StatusPill
          tone="failed"
          label={t("transfer.conflict.title", {
            index: index + 1,
            count: conflicts.length,
          })}
        />
        <Box component="span" sx={{ fontSize: type.title, fontWeight: 700 }}>
          {screen.name}
        </Box>
        <DeviceTags parts={screen} />
        <Box sx={{ flex: 1 }} />
        <Button
          size="small"
          variant="outlined"
          disabled={index === 0}
          onClick={() => onIndex(index - 1)}
        >
          {t("transfer.conflict.previous")}
        </Button>
        <Button
          size="small"
          variant="outlined"
          disabled={index >= conflicts.length - 1}
          onClick={() => onIndex(index + 1)}
        >
          {t("transfer.conflict.next")}
        </Button>
        <IconButton aria-label={t("transfer.conflict.close")} onClick={onClose}>
          <Close />
        </IconButton>
      </DialogTitle>
      <DialogContent sx={{ bgcolor: tokens.ground, pt: 2 }}>
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", md: "repeat(3, minmax(0, 1fr))" },
            gap: 2,
            pt: 2,
          }}
        >
          {columns.map((column) => (
            <Box
              key={column.testId}
              data-testid={column.testId}
              sx={{
                bgcolor: tokens.surface,
                border: `1px solid ${tokens.border}`,
                borderRadius: radius.card,
                p: 2,
                display: "flex",
                flexDirection: "column",
                gap: 1.5,
              }}
            >
              <Box>
                <Typography
                  sx={{
                    fontWeight: 700,
                    fontSize: type.body,
                    fontFamily:
                      column.testId === "conflictBase"
                        ? undefined
                        : tokens.mono,
                  }}
                >
                  {column.title}
                </Typography>
                <Typography
                  sx={{ fontSize: type.caption, color: tokens.textMuted }}
                >
                  {column.sub}
                </Typography>
              </Box>
              <Box sx={{ alignSelf: "center" }}>
                <ScreenPicture
                  name={column.picture}
                  alt={column.title}
                  width={200}
                  height={360}
                />
              </Box>
              {column.changes && (
                <Box
                  sx={{
                    borderTop: `1px solid ${tokens.border}`,
                    pt: 1.5,
                    display: "flex",
                    flexDirection: "column",
                    gap: 0.75,
                  }}
                >
                  <Typography
                    sx={{
                      fontSize: type.caption,
                      fontWeight: 600,
                      color: tokens.textSecondary,
                    }}
                  >
                    {t("transfer.conflict.changedSince")}
                  </Typography>
                  {column.changes.map(([label, changed]) => (
                    <Box
                      key={label}
                      sx={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 1,
                        fontSize: type.small,
                      }}
                    >
                      <span>{label}</span>
                      <Box
                        component="span"
                        sx={{
                          fontWeight: changed ? 600 : 400,
                          color: changed
                            ? tokens.status.changed.fg
                            : tokens.textMuted,
                        }}
                      >
                        {changed === null
                          ? t("transfer.conflict.unknown")
                          : changed
                            ? t("transfer.conflict.changed")
                            : t("transfer.conflict.unchanged")}
                      </Box>
                    </Box>
                  ))}
                </Box>
              )}
            </Box>
          ))}
        </Box>
        <RadioGroup
          value={decision ?? ""}
          onChange={(event) => onDecide(event.target.value as TransferDecision)}
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" },
            gap: 2,
            mt: 2,
          }}
        >
          {(
            [
              [
                "source",
                t("transfer.takeSource", { branch: fromBranch }),
                t("transfer.conflict.takeSourceHelp", {
                  source: fromBranch,
                  target: toBranch,
                }),
              ],
              [
                "target",
                t("transfer.keepTarget", { branch: toBranch }),
                t("transfer.conflict.keepTargetHelp", {
                  target: toBranch,
                  source: fromBranch,
                }),
              ],
            ] as const
          ).map(([value, title, help]) => (
            <FormControlLabel
              key={value}
              value={value}
              data-testid={`decide-${value}`}
              control={<Radio />}
              label={
                <Box>
                  <Typography sx={{ fontWeight: 600, fontSize: type.body }}>
                    {title}
                  </Typography>
                  <Typography
                    sx={{ fontSize: type.small, color: tokens.textSecondary }}
                  >
                    {help}
                  </Typography>
                </Box>
              }
              sx={{
                m: 0,
                p: 1.5,
                alignItems: "flex-start",
                borderRadius: radius.card,
                border: `1px solid ${decision === value ? tokens.brand : tokens.borderStrong}`,
                bgcolor: decision === value ? tokens.brandSoft : tokens.surface,
              }}
            />
          ))}
        </RadioGroup>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2, gap: 1 }}>
        <Typography
          sx={{ flex: 1, fontSize: type.small, color: tokens.textMuted }}
        >
          {t("transfer.conflict.noCombine", { target: toBranch })}
        </Typography>
        <Button
          variant="contained"
          disabled={!decision}
          onClick={() =>
            index < conflicts.length - 1 ? onIndex(index + 1) : onClose()
          }
        >
          {index < conflicts.length - 1
            ? t("transfer.conflict.next")
            : t("transfer.conflict.close")}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
