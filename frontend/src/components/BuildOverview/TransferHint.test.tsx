import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { TransferHint } from "./TransferHint";
import { testVariationService } from "../../services";

jest.mock("../../services", () => ({
  testVariationService: { getTransferBranches: jest.fn() },
}));

const branches = (pendingCount: number) => ({
  sources: {
    pending: [
      {
        branchName: "feature/login",
        pendingCount,
        screens: pendingCount,
        lastChangeAt: "2026-12-01T00:00:00Z",
        lastChangeBy: null,
        lastChangeById: null,
        features: [],
      },
    ],
    others: [],
    withoutBaselines: 0,
  },
  targets: { pinned: [], all: [] },
});

const hint = (props: Partial<React.ComponentProps<typeof TransferHint>>) =>
  render(
    <MemoryRouter>
      <TransferHint
        projectId="p1"
        branchName="feature/login"
        mainBranch="main"
        waiting={0}
        {...props}
      />
    </MemoryRouter>,
  );

describe("TransferHint (083)", () => {
  beforeEach(() =>
    (testVariationService.getTransferBranches as jest.Mock).mockResolvedValue(
      branches(3),
    ),
  );

  it("offers the transfer when nothing in the build waits", async () => {
    hint({});

    expect(await screen.findByTestId("transferHint")).toHaveTextContent(
      "3 baselines accepted in feature/login",
    );
    expect(screen.getByTestId("transferHintAction")).toHaveAttribute(
      "href",
      "/variations/p1/transfer?from=feature%2Flogin&to=main",
    );
  });

  it("stays away while a check waits for a decision", async () => {
    hint({ waiting: 2 });

    await waitFor(() =>
      expect(testVariationService.getTransferBranches).toHaveBeenCalled(),
    );
    expect(screen.queryByTestId("transferHint")).toBeNull();
  });

  it("stays away in the main branch and with nothing to move", async () => {
    const { unmount } = hint({ branchName: "main" });
    expect(testVariationService.getTransferBranches).not.toHaveBeenCalled();
    unmount();

    (testVariationService.getTransferBranches as jest.Mock).mockResolvedValue(
      branches(0),
    );
    hint({});
    await waitFor(() =>
      expect(testVariationService.getTransferBranches).toHaveBeenCalled(),
    );
    expect(screen.queryByTestId("transferHint")).toBeNull();
  });
});
