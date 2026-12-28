import {createHash} from 'node:crypto';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
export const meshWorkerPath = 'candidates/modules/quantity/2.1.0-alpha.10/quantity.worker.js';
export const meshLicensePath = 'candidates/modules/quantity/2.1.0-alpha.10/MESHOPTIMIZER-LICENSE.txt';
export const meshLicenseDigest = 'd1bc307ff896c7fc65e3ff4823cc478194f7a5bc6436f99534ebede4d9e2017a';
const workerDigest = '6e69934b46bec7f3adf77f28dd026b8494ac6411b5a23de6d36dae535863ff43';

// Only the five v0.22 packed WebAssembly literals may satisfy this review.
// Both the enclosing worker and the precise literal spans are bound.
const spans = [
  {
    "start": 53344,
    "end": 65546,
    "digest": "28f34e168308453006a4811859b816e6f8389e374310f29ada83b704a3879a03"
  },
  {
    "start": 72858,
    "end": 79883,
    "digest": "c28511d06115118be2f49ce30b3ef12350de4b4bc8241a0e2857e1d30099527b"
  },
  {
    "start": 79905,
    "end": 91751,
    "digest": "6cf8caa3e9084b40e1ad4c1d0237db31af733e184a9261fc3f9ef01747e23fa2"
  },
  {
    "start": 98092,
    "end": 118802,
    "digest": "234808199e10a92b1581ba48e07aef24506113c85ef94f058b7452867e75fe5c"
  },
  {
    "start": 131469,
    "end": 142089,
    "digest": "a12fc4fd95dc39f06f4e5ff76d74a703e140416c170430cb87f647412a69e728"
  }
];

export function verifiedMeshRanges(path, bytes, text) {
  if (path !== meshWorkerPath || sha(bytes) !== workerDigest) return [];
  if (!spans.every(({start, end, digest}) => sha(text.slice(start, end)) === digest)) {
    throw Error('PAGES_MEDIA_REVIEW');
  }
  return spans;
}

export function verifyMeshNotice(files) {
  if (!files.has(meshWorkerPath)) return;
  const notice = files.get(meshLicensePath);
  if (!notice || sha(notice) !== meshLicenseDigest) throw Error('PAGES_MEDIA_LICENSE');
}
