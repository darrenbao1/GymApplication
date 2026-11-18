# GymTracker visual system

Reference: [SAM Directory](https://sam.directory/), captured 18 November 2026. Inspected the full-page screenshot and a crop of its price-history chart. Firecrawl branding extraction supplied the values below; the retrieved HTML did not include source stylesheets, so spacing and secondary colours are visual estimates. Reference screenshots are local inspection artifacts under `.runtime/design-reference/`.

## Observed reference

- Inter interface text; monospace data and identifiers.
- Primary/action blue `#2456D6`, white `#FFFFFF` background, dark `#1C1D1F` text from branding extraction.
- Fine cool-grey borders, pale grey-blue inset data surfaces, mostly flat white cards.
- Blue chart line with circular observations, thin horizontal grid and muted labels. The reference also uses dashed amber benchmarks when the data supplies a real benchmark.
- Small green status badges and restrained amber status/secondary data. Marketing gradients exist on the reference hero; they are not part of this app adaptation.
- Branding extraction reports a 4px spacing base and 7px common radius; these are not verified source CSS. Its 64px headline and 18px body belong to the marketing page, not gym controls.

## App adaptation

Proposed tokens: background `#F7F9FC`, white surface, raised `#F1F4F9`, border `#E1E7F0`, ink `#1C2434`, secondary `#526178`, muted `#66758C`, accent `#2456D6`, accent wash `#EDF3FF`. Green completion and amber assistance surfaces are semantic, not decoration.

- Preserve Inter, existing line icons, GT assets, page order, routine wizard, timers and one left-hand logo. No header page label or duplicate right-hand logo.
- Keep cards 12–14px, controls 8–10px, action pills and the compact blue rest island. Main action uses blue; ordinary controls stay neutral.
- Active navigation uses a fine blue indicator and text. Completed routines use a quiet green surface; next routine uses pale blue and a blue edge. Assistance hints may use pale amber.
- Progress metric selector and time filter remain. Put the selected metric's figure above the chart, without an additional estimate badge. Line charts use blue ink and white/blue dots; selected points have a clear halo and guide. Total-lifted sessions use simple blue columns. Assistance charts use teal. Keep keyboard selection, full saved sets and all actual values. No invented growth percentage, benchmark or coaching claim.
- Use tabular figures, compact axis labels, visible keyboard focus, 44px controls and existing responsive layout. Support reduced motion. No new font download or chart library.

## Implementation and checks

Update existing CSS tokens and component rules in `src/app/globals.css`; adapt the SVG and metric placement in `src/components/exercise-history.tsx`. Calculations, persistence, auth and deployment stay untouched. Verify with the production build and existing API/browser suite; inspect real seeded routine, workout and progress screenshots at 320/390/1280px. Keep all work local.

UI-polish workflow informed by unslop, Damir Sokolovsky ([heydamir.design/unslop](https://heydamir.design/unslop)), CC BY 4.0. Audit: warm/black surfaces obscure data hierarchy; boxed figures repeat too much; chart and navigation lack a shared accent. This pass changes colour, hierarchy and chart presentation while keeping the established product flow.

Design direction: GymTracker records real lifting sessions. Character: calm, precise, encouraging. World: a training log with readable measurements. Colour moments: the progress chart and completed/next-workout states. Signature: a subtle blue next-workout edge paired with the next-set indicator.

Verification: local typecheck passed. Docker production build `socialgym:design-refresh-test` passed 45 unit tests (one optional DB test skipped), lint and Next/TypeScript build. The full existing API/worker/PWA/browser suite passed, including all progress metrics, session selection, keyboard interaction, responsive centred dialogs, draft/rest preservation and finishing workouts. Inspected real 390px routine/workout and line/column chart screenshots, plus responsive checks at 320/390/1280px. Final review found no material issues. Visual QA found one old warm Past plans surface, subsequently changed to the shared raised-surface token. No data, environment, dependency, migration or hosting changes; no commit or push.

Brand refinement: the GT circle now uses accent blue #2456D6 with white lettering. Regenerated regular, maskable and Apple icons plus compatible old asset URLs. Public service-worker cache v3 refreshes the icons after activation; the existing app installation ID stays unchanged.

Blue logo verification: visually inspected the 512px icon; checked every regenerated icon dimension and accent-colour pixels, including opaque blue maskable/Apple corners. Unit suite: 45 passed, one optional direct-DB test skipped.

Menu refinement: replace the centred pill-button menu with a white full-height navigation panel: full width at <=760px, 420px right-hand drawer on desktop. Header shows the blue GT/name and a square Close action; plain icon/text rows highlight the current page, with Profile separated by a fine divider. Native dialog focus trapping, Escape and focus restoration remain; background scrolling is locked only while this menu is open.

PWA refresh: manifest, favicon/Apple metadata, header, offline and notifications now use new `gt-blue*` asset URLs. Old URLs remain available. Public worker cache v4 includes the new artwork; manifest ID `/` and app storage remain unchanged. Theme colour matches the cool app background. OS-managed icons may update later; if Windows retains the old icon, reinstall the app to request a fresh icon.

Profile refinement: remove the For new lifts caption beneath weight units. Show install help only after browser display-mode detection confirms it is a regular tab. Hide the whole install block in standalone/iOS standalone mode or after installation; track display-mode changes and clean up listeners. Do not infer installation from browser storage.

Install state lives in a root PWA provider so an appinstalled event remains known when switching Profile → Plan → Profile. It is intentionally not persisted as an installation claim across browser restarts, where a regular tab cannot reliably report another installed window. Root listeners are cleaned up; a new page load checks standalone/iOS mode again. Review confirmed the navigation edge case is resolved.

Menu/PWA/profile verification: production build `socialgym:menu-profile-pwa-test` passed unit tests (45 pass, one optional direct-DB skip), lint and Next/TypeScript build. Full API/worker/PWA/browser suite passed, including new blue manifest asset URLs, mobile fullscreen/desktop drawer bounds, installed-event hiding across Plan/Profile navigation, standalone reload hiding and caption removal. Inspected mobile 360px and desktop 1280px menu screenshots. Review confirmed no remaining material findings. Changes remain local; no environment or hosting changes.

Landing unslop pass (light polish): product is a lifting log for people recording sets; character calm, precise, direct; world a readable training notebook; visual moment the sample workout; signature the blue next-set edge used in the app. Kept the existing blue palette, GT and Inter.

Audit: redundant Google caption/eyebrow, generic oversized mobile headline, loosely grouped hero copy, uniformly black checked rows, and a preview pushed down the first screen. Spacing now follows 20/24/32px groupings; copy names lift tracking and progress; weight 500 and a 32–40px mobile headline improve balance. Desktop keeps the split layout. The preview is a semantic read-only sample table with two green completed sets, a blue next set and real-looking example values, not an interactive fake. Features stay in their original order; no new imagery, animation or claims.

Sign-in now shows weight units only; step stays per lift and Goal is absent. Aligned the small lock note with its text. Local browser checks passed at 320/390/1280px for landing overflow, CTA navigation and sample rows; sign-in kg/lbs selection and absent fields passed at 390px. Inspected before/after landing and sign-in screenshots. Unslop attribution above applies to this pass too.

Taskbar investigation: HTTP checks of localhost:3002 confirmed new blue SVG favicon links and blue pixels in every served manifest icon (192, 512 and maskable), all 200 responses. The specific installed Windows app/shortcut was not identified; do not assert its cache or installation origin as a confirmed root cause. Browser and install address are needed to distinguish an old installation from shell caching.

Google sign-in uses the official full-colour G asset, downloaded unchanged from https://developers.google.com/static/identity/images/g-logo.png and served locally as /icons/google-g.png. Source guidance: https://developers.google.com/identity/branding-guidelines . Replaced the typed G and used a white button surface with a neutral outline; OAuth flow stays unchanged.

Rest timer palette: pale accent-blue capsule, blue clock/text and a fine blue border. Expanded controls use a white panel, muted origin text, blue +30s / OK and neutral Skip. Countdown logic, size, positioning, alerts and notifications stay unchanged; keyboard focus remains blue and visible.

Workout completion control: use the same pale green surface and green tick as the landing sample. Retain the full workout button hit area and existing checked/unchecked behaviour; the glyph is 16px.

Workout row refinement: the set number, weight/reps steppers and Done control share one padded, rounded row. Completed rows use pale green; the next set uses pale blue and an inset blue edge, like the landing example. Header columns use the same inset/grid. Narrow phones keep more space for the weight input by tightening the set/reps columns.

Release verification: rebuilt `socialgym:release-ui-test` with 45 unit tests passing (one optional direct-DB skip), lint and production TypeScript/Next build. Updated the smoke test to the new landing headline; the full disposable API/worker/PWA/browser suite then passed. Inspected padded completed rows at 320px and desktop. Fresh review of the complete queued changes found no material issues. User authorized committing/pushing this release to main with personal identity dbao / darrenbao1. Local environment files and generated next-env.d.ts are excluded.
