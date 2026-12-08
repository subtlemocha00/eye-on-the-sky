# Claude Code Instructions — Eye on the Sky

## Read these before making changes

At the start of every task, read:

1. `README.md`
2. `docs/PROJECT_SPEC.md`
3. `docs/ASTRONOMY_CONTRACT.md` when touching astronomical calculations or time handling
4. `docs/ALIGNMENT_AND_POINTING.md` when touching alignment, pointing instructions, or object hopping
5. `docs/DATA_SCHEMAS.md` when touching JSON data or persistence
6. `docs/BUILD_PHASES.md` and `docs/TESTING.md`
7. `docs/OPEN_DECISIONS.md` for unresolved decisions relevant to the task

Also inspect the existing repository structure and current implementation. These documents are the project contract; do not replace them with assumptions based on a previous conversation or an incomplete prompt.

## Non-negotiable constraints

- Use vanilla HTML, CSS, and JavaScript only.
- No React, Vue, Angular, Svelte, jQuery, Tailwind, Bootstrap, component library, bundler, transpiler, or build step.
- No runtime AI, LLM, inference, or generative API calls.
- No backend, server function, local server dependency, home-PC dependency, account system, or companion process.
- The deployed application is a static PWA served over HTTPS by Vercel.
- Astronomy calculations and bundled data must work offline after the first successful load. Weather is allowed to degrade when offline, but must show the age of cached data and must never block astronomy.
- Do not use phone compass, gyroscope, device orientation, camera, or AR. The user explicitly establishes a pointing reference either from independently established True North or by physically centering an app-recommended celestial object.
- The Sun is computation-only for twilight/darkness. It must never appear as an observing target, receive pointing directions, or receive facts.
- Keep dependencies minimal and pin exact versions. Verify a dependency's real API and browser behavior before relying on it.
- Do not introduce placeholder content, TODOs, stubs, inert controls, fake sample results, or empty event handlers into a completed phase.

## Product and UX requirements

- Keep the interface simple, polished, modern, and approachable for adults and children.
- The main dashboard should show only high-value information. Do not turn it into a dense technical instrument panel.
- Put detailed astronomy values in object details and explain technical terms in a clear Help / “What does this mean?” section accessible from Settings.
- Design for outdoor use: dark default interface, optional deep-red night mode, readable type, strong contrast, and touch targets at least 48 × 48 CSS pixels.
- Use plain language alongside technical values. Never hide the raw azimuth or altitude from the detailed view.
- The application does not know the telescope's physical orientation. Never imply that it detects, tracks, or automatically calibrates the telescope.
- Support two explicit pointing-reference modes: True North (absolute AZ/ALT) and a physically centered celestial object (relative delta-AZ/delta-ALT).
- In object-reference mode, the user must confirm that the object is centered. Capture the object's AZ/ALT at that confirmation instant as a fixed mechanical reference (never recalculated as the object drifts). For each target, calculate the shortest signed azimuth difference and altitude difference from that stored reference to the target at the selected instant, for the same observer.
- After reaching a target, allow the user to mark that object as the new reference for the next hop. Active reference is in-memory only and cleared on full reload or location change.
- Alignment Targets should recommend bright, naked-eye-identifiable objects currently above the horizon, show their calculated AZ/ALT, and explicitly require the user to center the chosen object. Never recommend the Sun.

## Work discipline

1. Read the project documents and inspect the existing code before editing.
2. Check `git status`, current branch, HEAD, and configured remotes before making changes. Preserve unrelated and uncommitted work. Do not reset, clean, or overwrite existing user changes.
3. Implement only the phase explicitly requested. Do not start the next phase, even if it seems easy or related.
4. If a requirement is contradictory, an API signature differs from the documented contract, the repository state is unsafe, or a phase acceptance gate cannot be met, stop and report the exact issue. Do not silently work around it or change the product scope.
5. Prefer small, readable modules and pure functions for calculations. Keep astronomical calculations separate from DOM rendering and weather requests.
6. Do not add dependencies merely for convenience. Explain and obtain approval before adding any dependency beyond the approved runtime libraries.
7. Validate JSON data before use. Corrupt local storage or malformed bundled data must not crash the app.
8. Keep paths relative so the app works from the Vercel project root and service worker scope.
9. Keep all state user-facing: every control must work and provide visible feedback.
10. Test the actual changed behavior, run the relevant regression suite, and report exact results. Never claim a test passed if it was not run.

## Phase completion and Git

For each requested phase:

- Complete only that phase.
- Verify every acceptance item in `docs/BUILD_PHASES.md` and the relevant checks in `docs/TESTING.md`.
- Inspect the complete diff; remove accidental files, debug output, dead code, and test artifacts.
- Confirm the working tree contains only intentional changes.
- If the phase gate passes, create one clear phase-specific commit and push it to the configured `origin/main` branch. Verify local HEAD and `origin/main` match.
- If the gate fails, do not commit or push a failing implementation. Report what failed and the smallest corrective action needed.
- If `origin/main` is not configured, do not invent a remote or push to another branch; report the blocker.
- Stop after the completion report. Do not proceed to another phase.

Before beginning a later phase, confirm with the user that the previous phase's device-testing gate passed.

## Required completion report

Report:

1. Phase completed.
2. Starting commit and final commit hash.
3. Whether the commit was pushed and whether `origin/main` matches.
4. Files created, modified, and removed.
5. Tests run and exact results, including any skipped tests.
6. Acceptance-gate checklist with pass/fail status for each item.
7. Manual testing still required from the user.
8. Known limitations or unresolved decisions.
9. Confirmation that no later phase was started.
