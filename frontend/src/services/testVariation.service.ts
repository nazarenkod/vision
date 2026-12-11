import {
  TestVariation,
  TransferBranches,
  TransferItem,
  TransferPreview,
  TransferResult,
} from "../types";
import { InspectorTree } from "../types/insights";
import { handleResponse, authHeader } from "../_helpers/service.helpers";
import { API_URL } from "../_config/env.config";

const ENDPOINT_URL = "/test-variations";

function getList(projectId: string): Promise<TestVariation[]> {
  const requestOptions = {
    method: "GET",
    headers: authHeader(),
  };

  return fetch(
    `${API_URL}${ENDPOINT_URL}?projectId=${projectId}`,
    requestOptions,
  ).then(handleResponse);
}

/** One version's UI tree in the baseline history; null when it was accepted without one (081). */
function getBaselineUiTree(
  id: string,
  baselineId: string,
): Promise<InspectorTree | null> {
  return fetch(
    `${API_URL}${ENDPOINT_URL}/${id}/baselines/${baselineId}/ui-tree`,
    { method: "GET", headers: authHeader() },
  )
    .then(handleResponse)
    .then((tree) => tree || null);
}

function getDetails(id: string): Promise<TestVariation> {
  const requestOptions = {
    method: "GET",
    headers: authHeader(),
  };

  return fetch(`${API_URL}${ENDPOINT_URL}/details/${id}`, requestOptions).then(
    handleResponse,
  );
}

const query = (params: Record<string, string>) =>
  new URLSearchParams(params).toString();

/** Branches to move baselines from and into (083). */
function getTransferBranches(projectId: string): Promise<TransferBranches> {
  return fetch(
    `${API_URL}${ENDPOINT_URL}/transfer/branches?${query({ projectId })}`,
    { method: "GET", headers: authHeader() },
  ).then(handleResponse);
}

/** The source's screens and what a transfer would do to each (083). */
function getTransferPreview(
  projectId: string,
  fromBranch: string,
  toBranch: string,
): Promise<TransferPreview> {
  return fetch(
    `${API_URL}${ENDPOINT_URL}/transfer/preview?${query({ projectId, fromBranch, toBranch })}`,
    { method: "GET", headers: authHeader() },
  ).then(handleResponse);
}

function transfer(
  projectId: string,
  fromBranch: string,
  toBranch: string,
  items: TransferItem[],
): Promise<TransferResult> {
  return fetch(`${API_URL}${ENDPOINT_URL}/transfer`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeader() },
    body: JSON.stringify({ projectId, fromBranch, toBranch, items }),
  }).then(handleResponse);
}

function remove(id: string): Promise<TestVariation> {
  const requestOptions = {
    method: "DELETE",
    headers: authHeader(),
  };

  return fetch(`${API_URL}${ENDPOINT_URL}/${id}`, requestOptions).then(
    handleResponse,
  );
}

export const testVariationService = {
  getList,
  getDetails,
  getBaselineUiTree,
  getTransferBranches,
  getTransferPreview,
  transfer,
  remove,
};
