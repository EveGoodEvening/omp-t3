# Stock T3 options for the shim-backed Pi update notice

## Decision and scope

**No supported host-level route was found in the inspected released T3 compositions that retargets the existing Pi instance's installed/latest identity and update action to OMP, or permanently suppresses only that instance's update advisory while keeping it available.** The host has per-instance launch/environment settings, but not a per-instance maintenance-policy override. Its driver interfaces are not a loadable-provider plugin API.

Preferred implementable fallback: an **explicit, per-instance, shim-local opt-in that emits a documented synthetic Pi probe token**, leaves RPC and real diagnostics alone, and requires manual OMP/shim maintenance. This is bounded compatibility behavior, **not an honest OMP update check and not a native T3 notification-disable switch**. T3 can label the synthetic version “current” or “supported”; the shim cannot correct those host labels. That semantic cost must be recorded before implementation, not hidden behind “future-safe.”

This proposal is source-derived, not live UI/runtime proof. It uses T3 v0.1.13 (`bc0f04da94f64b5e487c598761a43b4cf06b2ac9`) and checks the relevant v0.1.9 (`24e77473ecf41bc1f7142529c7911c1c1aae1d76`) host surfaces. The selected OMP maintenance reference is v18.20.0 (`c308970263ae13744ea15ab67302e3dac840e266`, [tag resolution](https://api.github.com/repos/can1357/oh-my-pi/git/ref/tags/v18.20.0)); it is not a claim about the currently installed OMP. Local observations refer to the assigned initial shim code `3cd9e31`.

The [consumer evidence](pi-update-prompt-consumer.md) owns the Pi probe/parser/package/advisory investigation. This document adds the outer host configuration, driver registration, dismissal, and operational boundary. No implementation, installs, real updates, credentials, user-session access, host changes, or ledger edits were performed.

## Host-level options, independently checked

### 1. Per-instance settings do not supply a maintenance override

- [`packages/contracts/src/providerInstance.ts:75–84`](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/packages/contracts/src/providerInstance.ts#L75-L84) defines the outer envelope: `driver`, `displayName`, `accentColor`, `environment`, `enabled`, and driver-owned `config`. There is no package name, installed-version command, latest-version command, updater command, notification exclusion, or maintenance-enabled field. The [v0.1.9 envelope](https://github.com/pingdotgg/t3code/blob/24e77473ecf41bc1f7142529c7911c1c1aae1d76/packages/contracts/src/providerInstance.ts#L75-L84) has the same boundary.
- [`ProviderInstanceRegistry.ts:306–394`](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/apps/server/src/provider/ProviderInstanceRegistry.ts#L306-L394) decodes `config` with the selected driver's `configSchema`, then passes that typed config and resolved environment to `driver.create`. An arbitrary property preserved in raw settings is not an implemented hook.
- [`ProviderRegistry.ts:1015–1029`](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/apps/server/src/provider/ProviderRegistry.ts#L1015-L1029) resolves maintenance from the selected live instance's `snapshot.resolveMaintenance(options)`. It does not merge an operator-provided maintenance object.
- [`packages/provider-core/src/server/maintenance.ts:4–22`](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/packages/provider-core/src/server/maintenance.ts#L4-L22) does expose `packageName`, `lookupLatestVersion`, `compareVersions`, and `update` **to driver implementations**. These TypeScript interfaces are not configuration fields. The [host service interface](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/packages/provider-core/src/server/ProviderHost.ts#L33-L65) supplies settings, compatibility, paths, and host services; it does not register user-supplied maintenance handlers.
- [Pi driver construction, lines 90–125](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/packages/provider-pi/src/server/driver.ts#L90-L125) combines the per-instance environment with the host environment, but uses the driver's fixed `UPDATE` definition. An environment variable can instruct **our shim**; it cannot change the parent T3 process's maintenance definition.

**Conclusion:** renaming the entry “OMP,” selecting a different `binaryPath`, or adding an unsupported `maintenance` property cannot turn this into OMP maintenance. A path classified as manual-only still need not stop the Pi latest-version advisory, as already established by the consumer evidence. Redirecting npm metadata or substituting package-manager executables would be unsupported interception, not a maintenance override; installer-specific update paths can bypass the shim altogether.

### 2. A driver interface exists, but released hosts register a fixed driver list

- [`builtInDrivers.ts:1–46`](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/apps/server/src/provider/builtInDrivers.ts#L1-L46) statically imports and lists the built-in drivers, including `PiDriver` and `AcpRegistryDriver`.
- [`ProviderInstanceRegistryHydration.ts:197–218`](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/apps/server/src/provider/ProviderInstanceRegistryHydration.ts#L197-L218) constructs the registry with `drivers: BUILT_IN_DRIVERS`, not modules loaded from operator configuration. [v0.1.9 lines 190–207](https://github.com/pingdotgg/t3code/blob/24e77473ecf41bc1f7142529c7911c1c1aae1d76/apps/server/src/provider/ProviderInstanceRegistryHydration.ts#L190-L207) uses the same fixed composition.
- [`ProviderInstanceRegistry.ts:306–319`](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/apps/server/src/provider/ProviderInstanceRegistry.ts#L306-L319) makes an unregistered driver unavailable: `Driver '…' is not registered in this build.` An open string-shaped driver ID and unknown-config round-tripping are forward compatibility, not module loading.
- Primary architectural documentation, [`docs/internals/03_providers.md:22–36`](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/docs/internals/03_providers.md#L22-L36), places dedicated integrations in `packages/provider-<name>` and requires a maintainer decision to own a dedicated driver. It does not document a runtime native-driver loader.

**Conclusion:** supplying a new `ProviderDriver` implementation would require changing the host's built composition. Do not propose an imaginary plugin directory or registration setting.

### 3. Generic ACP is a real stock extension route, but not a replacement for existing Pi sessions

The supported extension point is **ACP Registry or a local ACP command**: [`docs/user/providers-acp.md:1–17`](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/docs/user/providers-acp.md#L1-L17). It creates an instance of `acpRegistry`; it does not load another Pi driver. Its [settings, lines 8–61](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/packages/provider-acp-registry/src/settings.ts#L8-L61) select registry/local source, command, arguments, and distribution. The [driver's maintenance object, lines 142–146](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/packages/provider-acp-registry/src/server/driver.ts#L142-L146), is manual-only with `packageName: null`; registry distribution refresh is a separate mechanism.

There is even an OMP-specific ACP elicitation helper, [`ompAcp.ts:25–66`](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/packages/provider-acp-registry/src/server/ompAcp.ts#L25-L66). Its existence does **not** make the Pi provider configurable as an OMP maintenance driver.

Native continuation identity includes driver and instance ([core `driver.ts:102–115`](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/packages/provider-core/src/server/driver.ts#L102-L115); [ACP creation, lines 652–660](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/packages/provider-acp-registry/src/server/driver.ts#L652-L660)). [Pi's user guide](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/docs/user/providers-pi.md#L15-L21) distinguishes same-instance native history from provider switching. [Portable handoffs](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/docs/user/portable-handoffs.md#L1-L13) transfer bounded conversation context, not reasoning traces, raw tool-call state, or attachments.

**Conclusion:** a separately configured OMP ACP instance may be useful for a separate migration project. It is not a setting that retargets the user's existing shim-backed Pi instance; a continued T3 thread is not proof of native Pi-session continuity. Do not silently change the driver, repurpose the existing instance ID, or claim feature parity.

### 4. Global update-check switch: supported, but too broad

- [`packages/contracts/src/settings.ts:1434`](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/packages/contracts/src/settings.ts#L1434) defines one server setting, `enableProviderUpdateChecks`, default `true`; [v0.1.9 line 1361](https://github.com/pingdotgg/t3code/blob/24e77473ecf41bc1f7142529c7911c1c1aae1d76/packages/contracts/src/settings.ts#L1361) does likewise.
- The actual **Settings → Maintenance → Check provider versions** control changes that scalar: [`SettingsPanels.tsx:2379–2421`](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/apps/web/src/components/settings/SettingsPanels.tsx#L2379-L2421). Its description explicitly includes model-catalog fetching and warns that new models may not appear when off.
- The project-scoped keys and provider overrides are enumerated in [`settings.ts:1212–1280`](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/packages/contracts/src/settings.ts#L1212-L1280): no project update-check key; provider override is only `enabled`.
- [Provider health interval UI, lines 1168–1198](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/apps/web/src/components/settings/ProviderSettingsPanel.tsx#L1168-L1198) controls shared background status/version/model refresh, not one instance's advisory. Pausing timers neither changes a previously published advisory nor establishes an update-check exemption on explicit refresh.
- [Managed policy documentation](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/docs/user/managed-policy.md#L125-L153) separates driver field restrictions from the T3 update feed/mode and underlying provider CLIs. An administrative policy is not a hidden per-instance provider-updater registry.

Turning the scalar off on one environment does not necessarily affect another environment, but affects unrelated providers **on that environment** and model metadata refresh. It violates the narrow goal. Disabling Pi itself avoids candidates by sacrificing new-turn availability; the [project-settings guide, lines 7–14](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/docs/user/project-settings.md#L7-L14) explicitly says no new turns start on a disabled provider. Neither is preferred.

### 5. Dismissal is not a durable per-instance update exclusion

- The provider-result pill stores `dismissedKeys` in component-local React state, not persistent settings: [v0.1.13 `SidebarProviderUpdatePill.tsx:46–65,113–121`](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/apps/web/src/components/sidebar/SidebarProviderUpdatePill.tsx#L46-L65); [v0.1.9 lines 44–59,105–114](https://github.com/pingdotgg/t3code/blob/24e77473ecf41bc1f7142529c7911c1c1aae1d76/apps/web/src/components/sidebar/SidebarProviderUpdatePill.tsx#L44-L59). The button says “Dismiss until provider status changes,” not “disable future checks.”
- [v0.1.13 pill logic, lines 332–387](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/apps/web/src/components/ProviderUpdateLaunchNotification.logic.ts#L332-L387) operates on terminal update outcomes keyed by status, driver, finish time, and message. This is separate from the [fresh `behind_latest` candidate predicate, lines 136–147](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/apps/web/src/components/ProviderUpdateLaunchNotification.logic.ts#L136-L147).
- The newer unified update path still calls `useProviderUpdates()` and computes availability from its candidates: [`useUpdateEverything.ts:81–109`](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/apps/web/src/components/sidebar/useUpdateEverything.ts#L81-L109). It does not consult the provider-result pill's dismissed set.
- “Later” is the restart-countdown action; “dismiss” closes a finished/failed run, not future offers: [`updateEverything.logic.ts:604–672`](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/apps/web/src/components/sidebar/updateEverything.logic.ts#L604-L672). The localStorage entry in [`updateEverythingRun.tsx:207–289`](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/apps/web/src/components/sidebar/updateEverythingRun.tsx#L207-L289) preserves an update **result** across restart, expires after ten minutes, and is consumed on read. It contains no persistent per-instance exclusion.

**Conclusion:** no evidenced “hide forever,” release-independent snooze, or persisted Pi-instance dismissal. Do not manually inject localStorage, edit the host database/status cache, or use CSS to make the offer appear disabled.

## Alternatives and why they do not solve the same problem

| Option | Result | Disposition |
| --- | --- | --- |
| Output the real installed OMP version, e.g. `18.20.0` | Truthful number in the wrong namespace. T3 still compares it with **Pi latest**, retains Pi maintenance, and rates it under Pi compatibility policy. Numerically suppresses today's notice only while Pi stays behind OMP. | Useful as explicit diagnostics, not an actual OMP update check; not the preferred suppression contract. |
| Probe OMP and fetch OMP latest inside the shim | Can implement a separate OMP check, but no supported way to publish its installed/latest/action tuple into the existing Pi host contract. | Unrequested second reminder/updater. Keep genuine OMP checks manual instead. |
| Fetch current Pi latest and echo it from `--version` | Misstates installed compatibility; adds network/auth/cache/error handling to health. A cold offline fallback can remain behind T3's warm latest cache. | Reject. |
| Increment the shim package/Pi base for each Pi release | Recurring publication work without proof of corresponding compatibility; not release-independent. | Reject. |
| Return no semver or exit nonzero | Fails the version/availability gate described in the consumer evidence. | Reject. |
| Put a disclaimer/prerelease before the real version | T3 extracts the first numeric triplet; prose is not an “updates disabled” field and suffixes do not change the base. | Not a remedy. |
| Global `enableProviderUpdateChecks=false` | Native suppression, but broad provider/model-catalog effects. | Document as an explicitly broader operator choice, not this implementation. |
| Change to generic ACP | Real stock route for a different protocol/instance, not same-instance Pi maintenance. | Separate migration, outside scope. |
| Fixed high, shim-reserved probe triplet | Deterministic scoped suppression under the known consumer and a stated comparison/policy bound. Still misleads host labels. | Preferred **opt-in fallback**, with the contract below. |

There is **no upstream-reserved semver triplet** for this shim in the inspected T3 contract. Calling a high value “future-safe” is unjustified. The [T3 comparator, `semver.ts:29–63,97–123`](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/packages/shared/src/semver.ts#L29-L63) parses ordinary finite numeric components; it supplies no infinity/disabled sentinel. Huge/overflowing components, invalid strings, or numeric precision tricks are not a safe alternative.

## Preferred bounded shim-local contract

This section proposes new behavior; **the named switch does not exist in initial code `3cd9e31`**.

1. Recognize only exact `OMPT3_SUPPRESS_PI_UPDATE_NOTICE=1`. Unset, empty, `0`, and other values preserve the existing version output. Keep it off by default. It affects only processes executing this shim with that environment.
2. In that mode, `--version`/`-v` returns exit 0 with first line **`9999.0.0`**, a constant reserved **inside this shim only**. Never derive it from network, time, upstream latest, OMP, or `package.json`; never publish this as the npm package version.
3. Label the token explicitly in subsequent output, while preserving the real package identity, for example:

   ```text
   9999.0.0
   omp-t3 1.5.2 (Pi-compatible shim)
   Pi probe token only: upstream Pi update notices suppressed; OMP updates are manual.
   ```

   `1.5.2` is illustrative; the real package value must remain package-derived. The first token is not an installed Pi version, not an OMP version, and not a tested compatibility level. T3 will ignore that explanation when extracting its version.
4. Keep `shimVersionInfo()`'s real identity/return meaning, package metadata, and the doctor's real shim/OMP identities unchanged. Limit the synthetic value to the opt-in CLI probe presentation. Add a clearly labeled mode/token/real-shim line to existing `--check` diagnostics; its current OMP path/version probe must remain real. Do not fabricate an OMP version when resolution/probing fails.
5. Do not spawn OMP, npm, curl, a shell, or an updater for the version response. The extra mode needs no cache or state files. RPC arguments, processes, generated hooks, ordinary data, errors, availability/discovery checks, and existing updater behavior remain unchanged.
6. **Bound:** after a successful fresh probe, the known comparator suppresses `behind_latest` for valid latest Pi releases not newer than `9999.0.0`; specifically, it covers the two inputs in the existing consumer evidence without per-Pi-release changes. A newer token, a different parser/comparison rule, or host policy against that token can break the workaround. No claim of all-future suppression.
7. Do not translate T3's updater into `omp update`, or add `--yes`. A suppressed offer is not revoked update authority. Some installer-classified T3 actions bypass the shim, and a stale candidate can predate the new probe. Manual maintenance instructions remain the supported route.

### Semantic and compatibility limits

The pinned [v0.1.13 bundled Pi policy, `model-manifest.json:105–113`](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/apps/server/src/provider/model-manifest.json#L105-L113), marks `>=0.84.3` supported and `<0.84.3` broken. Thus it would rate `9999.0.0` supported. That is a **host-policy consequence, not evidence that the shim implements an imaginary Pi release**.

Policies can change independently of the installed T3 release. [`ModelManifest.ts:28–29,113–120`](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/apps/server/src/provider/ModelManifest.ts#L28-L29) fetches metadata from upstream `main` and falls back to bundled driver policy; [lines 224–269](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/apps/server/src/provider/ModelManifest.ts#L224-L269) load persisted metadata, prefer newer manifests, and perform bounded refresh. The [compatibility resolver](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/apps/server/src/provider/providerCompatibility.ts#L73-L108) can classify a future token range as unknown, unsupported, or broken. The shim does not receive that policy in its bare `--version` call and cannot promise a policy-aware fallback.

Do not bypass a newly broken policy, silently change tokens, or fetch Pi latest to evade it. Reassess the workaround against new T3/manifest behavior. This is different from tracking every upstream Pi release. If a synthetic host version and its misleading host labels are unacceptable, **there is no evidenced stock route meeting all the present constraints**; do not describe the global switch or driver migration as a scoped fix.

### Exact proposed operator setup

**Erratum (v0.1.9 and v0.1.13):** The original “Save” instruction did not match the existing-instance editor. `ProviderInstanceCard` mounts `ProviderEnvironmentSection` under **Environment** ([v0.1.9](https://github.com/pingdotgg/t3code/blob/24e77473ecf41bc1f7142529c7911c1c1aae1d76/apps/web/src/components/settings/ProviderInstanceCard.tsx#L1362-L1384), [v0.1.13](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/apps/web/src/components/settings/ProviderInstanceCard.tsx#L1446-L1469)). **Add variable** only creates a sensitive draft; committed edits publish valid named rows and **×** publishes removal ([v0.1.9](https://github.com/pingdotgg/t3code/blob/24e77473ecf41bc1f7142529c7911c1c1aae1d76/apps/web/src/components/settings/ProviderInstanceCard.tsx#L379-L575), [v0.1.13](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/apps/web/src/components/settings/ProviderInstanceCard.tsx#L391-L592)). The name and plain-text value use `DraftInput`; Enter triggers blur and blur commits a changed field ([v0.1.9](https://github.com/pingdotgg/t3code/blob/24e77473ecf41bc1f7142529c7911c1c1aae1d76/apps/web/src/hooks/useCommitOnBlur.ts#L21-L34), [v0.1.13](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/apps/web/src/hooks/useCommitOnBlur.ts#L21-L34)). The refresh icon is in the Providers header, not the instance editor: **Refresh provider status** is its accessible name and tooltip in both versions ([v0.1.9](https://github.com/pingdotgg/t3code/blob/24e77473ecf41bc1f7142529c7911c1c1aae1d76/apps/web/src/components/settings/ProviderSettingsPanel.tsx#L1004-L1032), [v0.1.13](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/apps/web/src/components/settings/ProviderSettingsPanel.tsx#L1058-L1090)). v0.1.13 localizes those labels and offers a check button for a committed secret reference where supported; neither changes the plain-text flow.

After the reviewed implementation is installed through the operator's existing shim channel:

1. Open **Settings → Providers** on the environment actually running the shim. Select the **existing Pi instance**. Preserve its instance ID, driver `pi`, enabled state, account, model selections, and session configuration. Do not create an ACP replacement.
2. Keep **Binary Path** pointing to the intended absolute `omp-t3` executable. Keep **Arguments/Launch arguments** blank as in this repository's current setup instructions. The host version probe does not use those arguments.
3. In **that instance's Environment → Variables**, use **Add variable** only if the row is absent. On a new row, switch its lock to **Plain text**, then enter name `OMPT3_SUPPRESS_PI_UPDATE_NOTICE` and value `1`. On an existing row, edit the value instead. Leave the server-wide **Check provider versions** setting unchanged. Do not export the variable from the T3 service, shell profile, or all-environments settings.
4. Press Enter or leave each edited field to apply it, then use **Refresh provider status** in the Providers header. Do not click **Update** to clear the old notice. The proof is a new status snapshot from the configured binary, not an old cached row or result pill disappearing.
5. Inspect a matching terminal probe if needed:

   ```sh
   OMPT3_SUPPRESS_PI_UPDATE_NOTICE=1 /absolute/path/to/omp-t3 --version
   OMPT3_SUPPRESS_PI_UPDATE_NOTICE=0 /absolute/path/to/omp-t3 --version
   /absolute/path/to/the/resolved/omp --version
   ```

   The first shows the token and real shim identity; the second restores existing shim version reporting; the third reports real OMP. Use the OMP path selected by `OMP_PATH` or the shim's normal resolution, not an unrelated executable from a different shell PATH. `omp-t3 --check` is a broader integration diagnostic and can create session symlinks; it is not a pure version read.
6. To opt out, remove the row with **×** or change the value to `0` and commit the edit. Use explicit `0` for an inherited `1`. Refresh provider status again. No cache deletion or provider/session migration is required. The Pi advisory may return, which is the expected rollback.

The outer per-instance environment is supported in both inspected releases. [`instanceEnvironment.ts:8–36`](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/packages/provider-core/src/server/instanceEnvironment.ts#L8-L36) merges explicit entries over inherited values. If an operator previously exported the switch globally, removing the instance row alone is insufficient; an explicit `0` overrides the inherited `1`. No global export should be introduced by this remedy.

### Offline/cache behavior

- The shim's opt-in probe remains local and deterministic, with no latest-version lookup or shim cache. Missing network, npm, OMP, or writable cache directories must not change this **version response**. This does not claim chat works without OMP or its required resources; ordinary discovery/runtime failures stay visible.
- T3 still owns and may perform its Pi latest-version lookup. Suppression is not network isolation or disabling that request. Cold latest lookup failure gives advisory `unknown`, not an OMP-current claim. A warm cached Pi latest below the bound still gives `current` against the token, so the false behind-latest offer stays absent.
- [T3's latest cache, `ProviderLatestVersions.ts:12–13,43–80`](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/packages/provider-core/src/server/ProviderLatestVersions.ts#L12-L13), caches found versions for an hour and null for a minute; explicit fresh/invalidation paths exist. Do not assume offline means null immediately, or that all T3 status caches are gone after restarting the shim.
- A persisted/previously published provider snapshot may show the former version or offer until refreshed successfully. Do not patch host caches. A failed refresh is not proof of suppression.
- Existing terminal failure/result pills are separate from new update candidates and can require their ordinary dismissal. Other real Pi instances may still generate a driver-labeled “Pi” offer; this workaround must not suppress them.

## Genuine manual maintenance: separate OMP from omp-t3

All commands below are operator instructions, **not commands run during this investigation**.

| Target | Real operation | Important distinction |
| --- | --- | --- |
| Installed OMP version | `/absolute/path/to/the/resolved/omp --version` | Never infer this from T3's Pi label or the synthetic token. |
| OMP update check | `/absolute/path/to/the/resolved/omp update --check` | Real OMP updater, real release source/installed identity; network-dependent. Failure/offline is not “up to date.” |
| OMP update | `/absolute/path/to/the/resolved/omp update` | Explicit potentially mutating operator action. Uses OMP's installer/channel handling; follow its refusal/guidance for externally managed installs. No implicit canary/stable switch or force. |
| OMP installed by Homebrew | `brew upgrade can1357/tap/omp` | OMP formula, not the shim formula. For Nix, update the flake/profile owning OMP and rebuild rather than trying to self-mutate the store. |
| Linked shim checkout / direct Binary Path | `git -C /absolute/path/to/omp-t3 pull --ff-only` on the intended tracked fork branch | Current shim has no build/dependencies; restart affected sessions after changing source. A detached pinned checkout requires selecting the intended reviewed ref instead of blindly pulling. |
| Git-URL shim install | Rerun `npm install -g 'git+https://github.com/EveGoodEvening/omp-t3.git#<reviewed-ref>'` with the intended actual fork/ref | npm 12 may require command-scoped `--allow-git=all` for that trusted source. Do not use the upstream registry updater to maintain a fork. |
| Upstream-registry shim only | `npm update -g omp-t3` | Updates the shim, not OMP. Not the correct route for this fork's unpublished changes. |
| Upstream Homebrew shim only | `brew upgrade hashangit/omp-t3/omp-t3` | Different package/channel from OMP. Not a fork update. |

OMP primary evidence: [`update-cli.ts:52–56`](https://github.com/can1357/oh-my-pi/blob/c308970263ae13744ea15ab67302e3dac840e266/packages/coding-agent/src/cli/update-cli.ts#L52-L56) identifies its own package, formula, and mise tool; [lines 2268–2302](https://github.com/can1357/oh-my-pi/blob/c308970263ae13744ea15ab67302e3dac840e266/packages/coding-agent/src/cli/update-cli.ts#L2268-L2302) distinguish check-only results and Nix refusal; [lines 2340–2409](https://github.com/can1357/oh-my-pi/blob/c308970263ae13744ea15ab67302e3dac840e266/packages/coding-agent/src/cli/update-cli.ts#L2340-L2409) implement the real command and document `update --check`. Native-binary and package-managed OMP releases need not use the same release source; let OMP's own updater resolve that rather than adding a shim npm-latest approximation.

Local shim evidence: [README installation/update guidance](../README.md#updating-or-removing-a-fork-installation), [`bin/omp-t3:82–90`](../bin/omp-t3), and [`src/updater.js:123–169`](../src/updater.js). `omp-t3 update` / `update --self` currently return guidance without performing the upgrade; `--yes` can invoke the shim's detected package manager. Neither updates OMP. Git-URL fork installs can be misclassified as npm ownership, so their suggested upstream command is not authoritative. Preserve the existing manual flow; do not add a new automatic updater under the guise of fixing a notice.

## Reproducible implementation oracle

No test result is claimed here. The following is the proposed acceptance oracle, to run after implementation, with synthetic dependencies and no user credentials or real package operations.

### Boundary under test

Use the actual shim CLI output as the input to the pinned consumers identified in [R1](pi-update-prompt-consumer.md): `--version` invocation/parser, availability gate, advisory comparison, compatibility enrichment, and UI candidate predicate. Prefer a fixture/import of the pinned implementation; if extraction is required, retain exact source provenance and behavior rather than replacing it with a hand-written “not behind” boolean. Return controlled latest-version results at the lookup boundary, not a canned final advisory.

The host's full Effect scheduling and a live UI remain separate evidence limits. A narrow consumer fixture proves the version decision, not a successful live chat or policy-independent compatibility.

### Required cases

| Case | Expected decision |
| --- | --- |
| Default/unset mode; real shim first token `1.5.2`; latest `1.6.0`, then `1.7.0` | Existing false `behind_latest` candidate remains as the control. |
| Exact opt-in; same output/token; latest `1.6.0`, then `1.7.0` | Both parsed as `9999.0.0`; existing minimum gate passes; pinned v0.1.13 bundled policy rates it supported; advisory `current`; no update candidate. No intervening code/config/token edit. |
| Cold offline/null latest | Advisory `unknown`, no behind-latest candidate; version probe still succeeds. |
| Offline with warm cached `1.7.0` | Advisory `current`, no behind-latest candidate; do not replace the cache with null just to pass. |
| Explicit `0`, empty, or other non-`1` value | Original real package-derived output and comparison, not suppression. |
| Unrelated provider behind latest; genuine Pi sibling without the opt-in behind latest | Their own advisories and update targets stay unchanged. Driver-level grouping can change: when the manual-only shim stops being a `behind_latest` candidate, the genuine Pi sibling can become eligible for the aggregate one-click action. See the [executed candidate/grouping oracle](pi-update-prompt-oracle.md). |
| Fake OMP/npm/gh/curl executables reject or record every invocation; no writable shim cache; opt-in `--version` | Zero dependency invocations for that version response; no version cache/state writes; real shim identity remains visible. |
| Explicit `--check` against fake OMP version | Reports the synthetic mode separately from actual fake OMP/shim versions; failed/missing OMP stays a diagnostic failure. |
| Controlled latest `9999.0.1` | `behind_latest` returns: deliberate counterexample establishing the bound, not an “always hidden” claim. |
| v0.1.13 policy explicitly marks `9999.0.0` broken | Version/availability refusal remains visible. Never transform it into successful availability. Also exercise unknown/unsupported policy classifications without silently upgrading them to supported. |
| First snapshot cached with old shim version, then successful fresh version probe | Old notice can exist before refresh; post-refresh oracle is evaluated on the new snapshot. |

Use scratch HOME/XDG/Pi/OMP locations, inert doctors or the existing hermetic fixture convention, and recording/rejecting synthetic package managers. Do not allow the regression to invoke live `gh`, registry credentials, or an updater. The normal isolated RPC/discovery fixture should compare opt-in on/off launches and representative ordinary frames to show that only probe presentation changed. Existing updater tests should still prove guidance-only default behavior; no real upgrade is needed.

For source changes, run the focused CLI/version consumer tests and existing callers' output-contract tests after the final edit. Preserve separate coverage for actual shim identity and actual OMP diagnostics. The parent ledger owns final project-gate policy; this design-only pass ran no tests and created no runtime proof artifacts.
