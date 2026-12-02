// The Ship script's answer for one pull request: the decision, then the checkout it hands a fix to, then the
// Landed branch at done. `pr ship` and `recap` both read it, so neither can answer an Action the other would not.

import { type Checkout, withCheckout } from "./checkout.ts"
import { type Answer, decide, type Policy } from "./decide.ts"
import { withLanded } from "./done.ts"
import type { PrState } from "./state.ts"

export { type Checkout, readCheckout } from "./checkout.ts"

/** The answer for `pr` at `now` under `policy`, from the checkout `at`, undefined where none is read, as under -R. */
export function shipAnswer(root: string, pr: PrState, now: number, policy: Policy, at: Checkout | undefined): Answer {
  return withLanded(root, pr, withCheckout(root, pr, decide(pr, now, policy), at), at)
}
