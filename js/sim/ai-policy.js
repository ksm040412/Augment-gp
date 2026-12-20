// Versioned standalone experiments. Legacy remains the only season policy.
export const TRIAL_AI_POLICIES=Object.freeze([
  'competition-v1','competition-v2','competition-v2-personality','competition-v2-blend',
  'competition-v3-release','competition-v3-hold','competition-v4',
]);
export function isTrialAiPolicy(value){ return TRIAL_AI_POLICIES.includes(value); }
