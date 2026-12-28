import { cutoverEnvironment, cutoverFingerprint } from './scope.mjs';

const repo = 'jason27252725-cpu/leaves-identity-sandbox';
const pages = 'https://api.github.com/repos/' + repo + '/pages/deployments';
const deploymentId = /^(?:[a-f0-9]{40}|[1-9][0-9]{0,19})$/;
const artifactId = /^[1-9][0-9]{0,15}$/;

function requireCase(valid) {
  if (!valid) throw Error('PAGES_CASE');
}

// report uses the existing runner identity channel. The GitHub token and
// Pages OIDC token stay in this job and are never part of an evidence request.
export async function runProtectedPages({ scope, artifact, env, getPagesIdentity, report,
  send = fetch, pollCount = 1, delay = ms => new Promise(resolve => setTimeout(resolve, ms)) }) {
  const fingerprint = cutoverFingerprint(scope);
  requireCase(env.GITHUB_ACTIONS === 'true' && env.GITHUB_JOB === 'protected-cutover' &&
    env.GITHUB_REPOSITORY === repo && env.GITHUB_REF === scope.ref && env.GITHUB_SHA === scope.workflowSha &&
    env.GITHUB_WORKFLOW_SHA === scope.workflowSha && env.GITHUB_RUN_ID === scope.run &&
    env.GITHUB_RUN_ATTEMPT === String(scope.attempt) && env.LEAVES_CUTOVER_BINDING === fingerprint &&
    Number.isSafeInteger(pollCount) && pollCount >= 1 && pollCount <= 60 &&
    /^\S+$/.test(env.GITHUB_TOKEN ?? '') && /^[a-f0-9]{64}$/.test(artifact?.archiveDigest) &&
    typeof artifact?.id === 'string' && artifactId.test(artifact.id) &&
    Number.isSafeInteger(Number(artifact.id)));
  const request = async (action, id) => report({
    action, job: scope.job, fingerprint, artifactId: artifact.id, archiveDigest: artifact.archiveDigest,
    ...(id === undefined ? {} : { deploymentId: id })
  });
  const github = async (url, method, body) => {
    const res = await send(url, { method, body, redirect: 'error', cache: 'no-store',
      signal: AbortSignal.timeout(15000),
      headers: { Authorization: 'Bearer ' + env.GITHUB_TOKEN, Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json' } });
    if (res.status !== 200) throw Error('PAGES_PROVIDER');
    return res.json();
  };

  try {
    const original = await request('pages-reserve');
    let id = original?.deploymentId;
    if (original?.state === 'succeeded' && deploymentId.test(id)) return { state: 'RECORDED', deploymentId: id };
    if (original?.state === 'reserved' && original.mayCreate === true) {
      const oidc = await getPagesIdentity();
      requireCase(typeof oidc === 'string' && oidc.length > 0 &&
        Number.isSafeInteger(original.until) && Date.now() < original.until);
      const created = await github(pages, 'POST', JSON.stringify({
        artifact_id: Number(artifact.id), environment: cutoverEnvironment,
        pages_build_version: scope.workflowSha, oidc_token: oidc
      }));
      // The create response must contain the actual returned deployment ID.
      // Never infer it from SHA, artifact name, old logs or a status URL.
      id = typeof created?.id === 'string' ? created.id :
        Number.isSafeInteger(created?.id) ? String(created.id) : '';
      if (!deploymentId.test(id)) return { state: 'READ_DEPLOYMENT' };
      const saved = await request('pages-created', id);
      if (saved?.state !== 'created' || saved.deploymentId !== id) return { state: 'READ_DEPLOYMENT' };
    } else if (original?.state !== 'created' || !deploymentId.test(id)) {
      return { state: 'READ_DEPLOYMENT' };
    }
    for (let i = 0; i < pollCount; i++) {
      const status = await github(pages + '/' + id, 'GET');
      if (status?.status === 'succeed') {
        const saved = await request('pages-succeeded', id);
        return saved?.state === 'succeeded' && saved.deploymentId === id ?
          { state: 'RECORDED', deploymentId: id } : { state: 'READ_DEPLOYMENT' };
      }
      if (i + 1 < pollCount) await delay(5000);
    }
    return { state: 'WAIT_DEPLOYMENT' };
  } catch {
    // A provider or callback timeout can happen after a successful mutation.
    // A second caller may read a recorded ID, but cannot obtain another lease.
    return { state: 'READ_DEPLOYMENT' };
  }
}


// The same Publisher route already authenticates the protected workflow.
// This client sends only the bound receipt fields and a fresh identity token
// intended for that route. Pages credentials never enter this callback.
const publisher = 'https://gjeenpvcvcmfnwlvmriv.supabase.co/functions/v1/leaves-website-publisher/sandbox-core';

export function pagesReceiptReporter(getPublisherIdentity, send = fetch) {
  return async body => {
    const identity = await getPublisherIdentity(publisher);
    if (typeof identity !== 'string' || !identity) throw Error('PAGES_RECEIPT_HOLD');
    const result = await send(publisher, { method: 'POST', redirect: 'error', cache: 'no-store',
      signal: AbortSignal.timeout(15000),
      headers: { Authorization: 'Bearer ' + identity, 'Content-Type': 'application/json' },
      body: JSON.stringify(body) });
    if (result.status !== 200) throw Error('PAGES_RECEIPT_HOLD');
    return result.json();
  };
}