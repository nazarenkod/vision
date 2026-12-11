import React from "react";
import { Box, Button, Typography } from "@mui/material";
import { MergeType } from "@mui/icons-material";
import { Link as RouterLink } from "react-router-dom";
import { radius, tokens, type } from "../../theme";
import { useT } from "../../i18n";
import { testVariationService } from "../../services";
import { transferPageUrl } from "../../_helpers/baselineTransfer.helper";

/**
 * Once a feature branch's build has nothing left to decide, its baselines not yet moved are the
 * next step: the overview counts them and opens the transfer into the main branch (REQ-083-39).
 */
export const TransferHint: React.FunctionComponent<{
  projectId: string;
  branchName: string | null;
  mainBranch: string;
  waiting: number;
}> = ({ projectId, branchName, mainBranch, waiting }) => {
  const { t } = useT();
  const [pending, setPending] = React.useState(0);
  const applies =
    !!projectId && !!branchName && !!mainBranch && branchName !== mainBranch;

  React.useEffect(() => {
    setPending(0);
    if (!applies) return;
    let current = true;
    testVariationService
      .getTransferBranches(projectId)
      .then((branches) => {
        if (!current) return;
        const mine = branches.sources.pending.find(
          (branch) => branch.branchName === branchName,
        );
        setPending(mine?.pendingCount ?? 0);
      })
      // a hint, not the page's business: without the count it stays away
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [applies, projectId, branchName]);

  if (!applies || waiting > 0 || pending === 0) return null;
  return (
    <Box
      data-testid="transferHint"
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 2,
        p: 2,
        bgcolor: tokens.brandSoft,
        borderRadius: radius.card,
        flexWrap: "wrap",
      }}
    >
      <MergeType sx={{ color: tokens.brandDark }} />
      <Box sx={{ flex: 1, minWidth: 200 }}>
        <Typography sx={{ fontSize: type.body, fontWeight: 600 }}>
          {t("overview.transferHint", { count: pending, branch: branchName })}
        </Typography>
        <Typography sx={{ fontSize: type.small, color: tokens.textSecondary }}>
          {t("overview.transferHintHelp")}
        </Typography>
      </Box>
      <Button
        variant="contained"
        component={RouterLink}
        to={transferPageUrl(projectId, branchName, mainBranch)}
        data-testid="transferHintAction"
      >
        {t("overview.transferHintAction", { branch: mainBranch })}
      </Button>
    </Box>
  );
};
