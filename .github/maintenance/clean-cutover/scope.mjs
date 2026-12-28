import { copyReviewedFiles, createPagesArtifact, sha } from './pages-reviewed-artifact.mjs';

const repository = 'jason27252725-cpu/leaves-identity-sandbox';
export const cutoverEnvironment = 'leaves-sandbox-publisher';
const main = 'refs/heads/main';
const oid = /^[a-f0-9]{40}$/;
const digest = /^[a-f0-9]{64}$/;
const runId = /^[1-9][0-9]{0,19}$/;
const ticket = /^sb-only-[a-f0-9-]+$/;
const releaseId = /^v\d+\.\d+\.\d+-auto\.[1-9]\d{5}$/;

function ready(value, code) {
  if (!value) throw new Error(code);
}

function validVersion(value) {
  return releaseId.test(value?.releaseId) && digest.test(value?.manifestHash) &&
    Number.isSafeInteger(value?.revision) && value.revision > 0;
}

function sameVersion(value, expected) {
  return value?.environment === 'sandbox' && value.releaseId === expected.releaseId &&
    value.manifestHash === expected.manifestHash && value.revision === expected.revision;
}

function samePointer(value, expected) {
  return value?.environment === 'sandbox' && value.releaseId === expected.releaseId &&
    value.manifestHash === expected.manifestHash &&
    value.entry === 'site-releases/sandbox/' + expected.releaseId + '/candidates/core/index.html';
}

export function cutoverFingerprint(scope) {
  ready(scope?.repository === repository && scope.ref === main &&
    scope.environment === cutoverEnvironment && ticket.test(scope.job) &&
    runId.test(scope.run) && scope.attempt === 1 &&
    [scope.head, scope.sourceSha, scope.workflowSha, scope.workflowBlob].every(value => oid.test(value)) &&
    digest.test(scope.spec) && digest.test(scope.output) &&
    validVersion(scope.base) && validVersion(scope.target) &&
    scope.target.releaseId > scope.base.releaseId && scope.target.revision === scope.base.revision + 1, 'SCOPE');
  const version = value => [value.releaseId, value.manifestHash, value.revision];
  return sha(JSON.stringify([
    repository, main, cutoverEnvironment, scope.job, scope.run, scope.attempt, scope.head,
    scope.sourceSha, scope.workflowSha, scope.workflowBlob, scope.spec, scope.output,
    version(scope.base), version(scope.target)
  ]));
}

export function dispatchDigest(s){ready(s?.repository===repository&&s.ref===main&&s.environment===cutoverEnvironment&&ticket.test(s.job)&&[s.head,s.sourceSha,s.workflowSha,s.workflowBlob].every(x=>oid.test(x))&&digest.test(s.spec)&&validVersion(s.base)&&validVersion(s.target)&&s.target.releaseId>s.base.releaseId&&s.target.revision===s.base.revision+1,'PROPOSAL');let v=x=>[x.releaseId,x.manifestHash,x.revision];return sha(JSON.stringify(['review-start-v1',s.repository,s.ref,s.environment,s.job,s.head,s.sourceSha,s.workflowSha,s.workflowBlob,s.spec,v(s.base),v(s.target)]))}
