import React from "react";
import { Link, useLocation, useParams, useNavigate } from "react-router-dom";
import { TestVariation } from "../types";
import { testVariationService, staticService } from "../services";
import {
  Box,
  Button,
  ButtonBase,
  Link as MuiLink,
  ToggleButton,
  Typography,
} from "@mui/material";
import { ArrowBack, DeleteOutline } from "@mui/icons-material";
import { routes } from "../constants";
import { motion, tokens, radius, type } from "../theme";
import { recordDate } from "../_helpers/baselineHistory.helper";
import { staggered } from "../components/motion/Stagger";
import {
  buildProjectPageUrl,
  buildTestRunLocation,
} from "../_helpers/route.helpers";
import { TestVariationDetails } from "../components/TestVariationDetails";
import { useSnackbar } from "notistack";
import { useT } from "../i18n";
import TestStatusChip from "../components/TestStatusChip";
import { Baseline } from "../types/baseline";
import { useProjectFromAddress } from "../contexts";
import { BaseModal } from "../components/BaseModal";
import { SlidingToggleGroup } from "../components/motion/SlidingToggleGroup";
import { BaselineTreePair } from "../components/BaselineTrees/BaselineTreePair";
import { useBaselineTrees } from "../components/BaselineTrees/useBaselineTrees";
import {
  baselineTreesLocation,
  historyLocation,
  HistoryPlace,
  readHistoryPlace,
} from "../_helpers/baselineTrees.helper";

const TestVariationDetailsPage: React.FunctionComponent = () => {
  const navigate = useNavigate();
  const { enqueueSnackbar } = useSnackbar();
  const { t, formatDate } = useT();
  const { testVariationId } = useParams<{ testVariationId: string }>();
  const [testVariation, setTestVariation] = React.useState<TestVariation>();
  // inside a project's baseline the sidebar shows that project, not "Choose project"
  useProjectFromAddress(testVariation?.projectId);

  React.useEffect(() => {
    if (testVariationId) {
      testVariationService
        .getDetails(testVariationId)
        .then((item) => {
          setTestVariation(item);
        })
        .catch((err) =>
          enqueueSnackbar(err, {
            variant: "error",
          }),
        );
    }
  }, [testVariationId, enqueueSnackbar]);

  // the version, the view and the element live in the address, so the page on
  // the whole window comes back to them (REQ-081-09, 19)
  const location = useLocation();
  const place = readHistoryPlace(location.search);
  const go = (next: HistoryPlace) =>
    testVariationId &&
    navigate(historyLocation(testVariationId, next), { replace: true });

  // newest first, as the API sends them; the one shown is compared with the
  // one before it (REQ-018-63)
  const baselines = testVariation?.baselines ?? [];
  const pickedIndex = Math.max(
    0,
    baselines.findIndex((baseline) => baseline.id === place.baseline),
  );
  // another version keeps the view and the element, when it has it (REQ-081-09)
  const setPickedIndex = (index: number) =>
    go({ ...place, baseline: baselines[index]?.id });
  const picked = baselines[pickedIndex];
  const before = baselines[pickedIndex + 1];

  const treeView = place.view === "tree";
  // the trees come only once asked for (REQ-081-05)
  const trees = useBaselineTrees(testVariationId, picked, before, treeView);

  // the same delete as on the baseline's card, so a baseline found by its
  // history can be removed without going back to the list (REQ-075-02)
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const handleDelete = (variation: TestVariation) => {
    setConfirmDelete(false);
    testVariationService
      .remove(variation.id)
      .then((item) => {
        enqueueSnackbar(`${item.name} deleted`, { variant: "success" });
        navigate(`${routes.VARIATION_LIST_PAGE}/${variation.projectId}`);
      })
      .catch((err) => enqueueSnackbar(err, { variant: "error" }));
  };

  const openTestRun = (baseline: Baseline) => {
    const { testRun } = baseline;
    if (testRun && testVariation) {
      navigate({
        pathname: buildProjectPageUrl(testVariation.projectId),
        ...buildTestRunLocation(testRun.buildId, testRun.id),
      });
    }
  };

  const pane = (
    title: string,
    baseline: Baseline | undefined,
    testId: string,
  ) => (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        minWidth: 0,
        background: tokens.lightbox,
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          px: 1.5,
          height: 36,
          bgcolor: tokens.surface,
          borderBottom: `1px solid ${tokens.border}`,
        }}
      >
        {/* as written, not in capitals (REQ-075-01) */}
        <Typography
          data-testid={`${testId}Title`}
          sx={{ fontSize: type.small, fontWeight: 600, color: tokens.text }}
        >
          {title}
        </Typography>
        {baseline && (
          <Typography
            data-testid={`${testId}Date`}
            sx={{ fontSize: type.small, color: tokens.textMuted }}
          >
            {recordDate(baseline.createdAt, formatDate)}
          </Typography>
        )}
      </Box>
      <Box sx={{ p: 2, display: "grid", placeItems: "center", minHeight: 320 }}>
        {baseline ? (
          <Box
            sx={{
              position: "relative",
              display: "inline-flex",
              maxWidth: "100%",
            }}
          >
            <Box
              component="img"
              key={baseline.id}
              data-testid={testId}
              src={staticService.getImage(baseline.baselineName)}
              alt={`${title}: ${testVariation?.name ?? ""}`}
              className="v-enter"
              sx={{
                maxWidth: "100%",
                maxHeight: 640,
                objectFit: "contain",
                boxShadow: tokens.shadowShot,
                borderRadius: radius.control,
              }}
            />
          </Box>
        ) : (
          <Typography color="textSecondary">
            {t("baselines.nothingBefore")}
          </Typography>
        )}
      </Box>
    </Box>
  );

  return (
    <Box sx={{ px: 4, py: 3 }}>
      {testVariation && (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <Box
            className="v-enter"
            sx={{ display: "flex", flexDirection: "column", gap: 1 }}
          >
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 1,
              }}
            >
              <Button
                component={Link}
                to={`${routes.VARIATION_LIST_PAGE}/${testVariation.projectId}`}
                startIcon={<ArrowBack />}
                size="small"
                sx={{ color: tokens.textSecondary, px: 1 }}
              >
                {t("baselines.title")}
              </Button>
              <Button
                color="error"
                size="small"
                startIcon={<DeleteOutline />}
                onClick={() => setConfirmDelete(true)}
                data-testid="baselineDelete"
              >
                {t("baselines.delete")}
              </Button>
            </Box>
            <Typography
              variant="overline"
              sx={{ color: tokens.textMuted, lineHeight: 1 }}
            >
              {t("baselines.historyTitle")}
            </Typography>
            <Typography variant="h4" component="h1">
              {testVariation.name}
            </Typography>
            <TestVariationDetails testVariation={testVariation} />
          </Box>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "1fr", md: "320px minmax(0, 1fr)" },
              gap: 2,
              alignItems: "start",
            }}
          >
            <Box
              component="ol"
              aria-label={t("baselines.newestFirst")}
              sx={{
                listStyle: "none",
                m: 0,
                p: 1,
                bgcolor: tokens.surface,
                border: `1px solid ${tokens.border}`,
                borderRadius: radius.card,
                position: "relative",
                // the line the record dots sit on
                "&::before": {
                  content: '""',
                  position: "absolute",
                  left: 21,
                  top: 22,
                  bottom: 22,
                  width: 2,
                  bgcolor: tokens.border,
                },
              }}
            >
              {baselines.map((baseline, index) => {
                const on = index === pickedIndex;
                return (
                  <Box
                    component="li"
                    key={baseline.id}
                    data-testid="historyEntry"
                    data-picked={on ? "true" : "false"}
                    {...staggered(index, baselines.length)}
                    sx={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 1,
                      p: 1,
                      borderRadius: radius.control,
                      bgcolor: on ? tokens.brandSoft : "transparent",
                      transition: `background-color ${motion.base}ms ${motion.easing}`,
                      "&:hover": {
                        bgcolor: on ? tokens.brandSoft : tokens.subtle,
                      },
                    }}
                  >
                    <Box
                      aria-hidden="true"
                      sx={{
                        width: 10,
                        height: 10,
                        mt: 0.75,
                        ml: 0.5,
                        borderRadius: radius.control,
                        flexShrink: 0,
                        position: "relative",
                        zIndex: 1,
                        bgcolor: on ? tokens.brand : tokens.borderStrong,
                        boxShadow: `0 0 0 3px ${tokens.surface}`,
                        transform: on ? "scale(1.2)" : "none",
                        transition: `transform ${motion.base}ms ${motion.spring}, background-color ${motion.base}ms`,
                      }}
                    />
                    <Box
                      sx={{
                        flex: 1,
                        minWidth: 0,
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "flex-start",
                        gap: 0.25,
                      }}
                    >
                      <ButtonBase
                        onClick={() => setPickedIndex(index)}
                        aria-pressed={on}
                        sx={{
                          width: "100%",
                          minWidth: 0,
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "flex-start",
                          textAlign: "left",
                          gap: 0.25,
                          borderRadius: radius.control,
                        }}
                      >
                        <Box
                          sx={{
                            display: "flex",
                            gap: 1,
                            alignItems: "center",
                            width: "100%",
                          }}
                        >
                          {/* the date and the time in one line (REQ-046-55) */}
                          <Typography
                            data-testid="historyDate"
                            sx={{ fontWeight: 600, whiteSpace: "nowrap" }}
                          >
                            {recordDate(baseline.createdAt, formatDate)}
                          </Typography>
                          {index === 0 && (
                            <Typography
                              component="span"
                              sx={{
                                fontSize: type.caption,
                                fontWeight: 600,
                                color: tokens.brandDark,
                                whiteSpace: "nowrap",
                              }}
                            >
                              {`· ${t("baselines.inUse")}`}
                            </Typography>
                          )}
                          {baseline.testRun && (
                            <Box sx={{ ml: "auto" }}>
                              <TestStatusChip
                                status={baseline.testRun.status}
                              />
                            </Box>
                          )}
                        </Box>
                        {baseline.user && (
                          <Typography
                            variant="body2"
                            color="textSecondary"
                            sx={{ overflowWrap: "anywhere" }}
                          >
                            {`${baseline.user.firstName} ${baseline.user.lastName} <${baseline.user.email}>`}
                          </Typography>
                        )}
                        {/* a version moved from another branch says where from (REQ-083-22) */}
                        {baseline.transferredFromBranch && (
                          <Typography
                            data-testid="historyTransferred"
                            sx={{
                              fontSize: type.small,
                              color: tokens.textSecondary,
                            }}
                          >
                            {t("baselines.transferredFrom", {
                              branch: baseline.transferredFromBranch,
                            })}
                          </Typography>
                        )}
                      </ButtonBase>
                      {baseline.testRun && (
                        <MuiLink
                          component="button"
                          type="button"
                          onClick={() => openTestRun(baseline)}
                          sx={{
                            fontSize: type.small,
                            fontWeight: 600,
                            textAlign: "left",
                          }}
                        >
                          {t("baselines.openInReview")}
                        </MuiLink>
                      )}
                    </Box>
                  </Box>
                );
              })}
            </Box>
            <Box
              sx={{
                minWidth: 0,
                display: "flex",
                flexDirection: "column",
                gap: 1.5,
              }}
            >
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 1,
                }}
              >
                {/* screenshots as before, or each beside its UI tree (REQ-081-01, 02) */}
                <SlidingToggleGroup
                  size="small"
                  exclusive
                  value={place.view}
                  onChange={(_, view) =>
                    view && go({ ...place, view, baseline: picked?.id })
                  }
                  aria-label={t("baselines.view")}
                >
                  <ToggleButton value="screens" data-testid="historyScreens">
                    {t("baselines.viewScreens")}
                  </ToggleButton>
                  <ToggleButton value="tree" data-testid="historyTree">
                    {t("baselines.viewTree")}
                  </ToggleButton>
                </SlidingToggleGroup>
                <Box sx={{ flex: 1 }} />
                {treeView && picked && (
                  <Button
                    size="small"
                    data-testid="historyFullScreen"
                    onClick={() =>
                      navigate(
                        baselineTreesLocation(testVariation.id, {
                          ...place,
                          baseline: picked.id,
                        }),
                      )
                    }
                  >
                    {t("tree.fullScreen")}
                  </Button>
                )}
              </Box>
              {treeView && picked ? (
                <BaselineTreePair
                  selected={picked}
                  previous={before}
                  trees={trees}
                  chosen={place.node}
                  onChoose={(node) =>
                    go({ ...place, baseline: picked.id, node })
                  }
                />
              ) : (
                <Box
                  sx={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: "1px",
                    bgcolor: tokens.border,
                    border: `1px solid ${tokens.border}`,
                    borderRadius: radius.card,
                    overflow: "hidden",
                  }}
                >
                  {pane(t("baselines.selected"), picked, "historyPicked")}
                  {pane(t("baselines.previous"), before, "historyBefore")}
                </Box>
              )}
            </Box>
          </Box>
        </Box>
      )}
      {testVariation && confirmDelete && (
        <BaseModal
          open
          // the question is the title, said once: the name and the device are
          // on the page already, and a check's name can run to a paragraph
          // (REQ-075-04)
          title={t("baselines.deleteThis")}
          submitButtonText={t("baselines.delete")}
          onCancel={() => setConfirmDelete(false)}
          content={null}
          onSubmit={() => handleDelete(testVariation)}
        />
      )}
    </Box>
  );
};

export default TestVariationDetailsPage;
