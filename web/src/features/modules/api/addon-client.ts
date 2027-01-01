import {
  accessGet,
  accessMutate,
} from '../../access-management/api/access-client.ts'
import { ApiResponseError } from '../../../services/api/client.ts'
import {
  decodeAddonList,
  decodeAddonReceipt,
  decodeAddonReview,
  type AddonActivationReview,
  type AddonReviewIntent,
} from '../addon-registry-contract.ts'

function required<T>(value: T | null): T {
  if (value === null) throw new ApiResponseError('Invalid add-on response')
  return value
}

export const getAddons = (signal?: AbortSignal) =>
  accessGet(
    '/api/v1/modules/addons',
    (value) => required(decodeAddonList(value)),
    signal,
  )

// Only concrete, code-allowlisted add-on keys can reach these endpoints.
function activationPath(
  intent: AddonReviewIntent,
  operation: 'review' | 'commit',
): `/api/v1/modules/addons/${string}` {
  if (!['announcements', 'chat'].includes(intent.key))
    throw new ApiResponseError('Invalid add-on')
  return `/api/v1/modules/addons/${intent.key}/activation/${operation}`
}

export function reviewAddonActivation(intent: AddonReviewIntent) {
  return accessMutate(
    activationPath(intent, 'review'),
    'POST',
    {
      enabled: intent.enabled,
      policy_version: intent.expectedVersion,
    },
    (value) => required(decodeAddonReview(value, intent)),
    [200],
  )
}

export function commitAddonActivation(review: AddonActivationReview) {
  return accessMutate(
    activationPath(review, 'commit'),
    'POST',
    {
      enabled: review.enabled,
      policy_version: review.expectedVersion,
      review_token: review.token,
    },
    (value) => required(decodeAddonReceipt(value, review)),
    [200],
  )
}
