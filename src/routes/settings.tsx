/**
 * The reader's settings (ADR-0008): "tell me when", quiet hours, this
 * device's push alerts, the owner's Hark channel, the spoiler shield, and
 * signing out.
 */
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { BellRing, LogOut, Send } from "lucide-react";
import type { ReactNode } from "react";
import type { DevicePushState } from "@/lib/push-client";
import type { AlertSettingsPatch } from "@/server/alerts-data";
import { Loading } from "@/components/common";
import { useAction } from "@/components/noir/useAction";
import { devicePushState, disableDevicePush, enableDevicePush } from "@/lib/push-client";
import { signOutOfThisDevice } from "@/lib/sign-out";
import {
  getAlertSettings,
  sendTestHark,
  sendTestPush,
  subscribePush,
  unsubscribePush,
  updateAlertSettings,
} from "@/server/alerts";
import { currentUser } from "@/server/auth";
import { setShieldDefaultFn } from "@/server/stories";

export const Route = createFileRoute("/settings")({
  beforeLoad: async () => {
    const user = await currentUser();
    if (!user) throw redirect({ to: "/signin" });
    return { user };
  },
  loader: async ({ context }) => ({ view: await getAlertSettings(), user: context.user }),
  head: () => ({ meta: [{ title: "Settings — CrimeWeb" }] }),
  pendingComponent: () => <Loading message="Checking the wiring…" />,
  component: Settings,
});

const hhmm = (minutes: number | null) =>
  minutes === null
    ? ""
    : `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

function Section({
  id,
  title,
  lede,
  children,
}: {
  id: string;
  title: string;
  lede?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="mt-12 border-t border-line pt-8">
      <h2 id={id} className="display text-[30px]">
        {title}
      </h2>
      {lede && <p className="narrator mt-1.5 mb-0 text-[16px]">{lede}</p>}
      <div className="mt-5 space-y-3">{children}</div>
    </section>
  );
}

function Toggle({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="flex items-start justify-between gap-6 border border-line bg-ink-2 px-4 py-3">
      <span>
        <span className="block text-[15px] text-bone">{label}</span>
        {hint && <span className="mt-0.5 block text-[12.5px] text-bone-3">{hint}</span>}
      </span>
      <input
        type="checkbox"
        className="switch mt-0.5"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}

function Settings() {
  const { view, user } = Route.useLoaderData();
  const { busy, error, run } = useAction();
  const [notice, setNotice] = useState<string | null>(null);
  const s = view.settings;
  const save = (key: string, patch: AlertSettingsPatch) =>
    void run(key, () => updateAlertSettings({ data: patch }));

  return (
    <div className="mx-auto max-w-2xl px-[18px] pb-24 sm:px-10">
      <header className="pt-12">
        <div className="label label-sodium">Settings</div>
        <h1 className="display mt-3 text-[44px] sm:text-[64px]">Tell me when</h1>
        <p className="narrator mt-3 text-lg">
          A notice when a story you follow gets a new chapter, breaks wide, or reaches its ending.
          Notices never spoil: they name the story and the programme, and nothing a telling says.
        </p>
      </header>
      {(error || notice) && (
        <p role="status" className={`mt-4 text-sm ${error ? "text-crimson-2" : "text-sodium-2"}`}>
          {error ?? notice}
        </p>
      )}

      <Section id="alerts-title" title="Alerts">
        <Toggle
          label="Alerts"
          hint="The master switch. Off, nothing is sent anywhere."
          checked={s.enabled}
          disabled={busy === "enabled"}
          onChange={(on) => save("enabled", { enabled: on })}
        />
        <div className={`space-y-3 ${s.enabled ? "" : "pointer-events-none opacity-50"}`}>
          <Toggle
            label="A new chapter airs"
            hint="A programme tells more of a story you follow."
            checked={s.newChapter}
            disabled={busy === "newChapter"}
            onChange={(on) => save("newChapter", { newChapter: on })}
          />
          <Toggle
            label="A story breaks wide"
            hint="A second programme picks up a story you follow."
            checked={s.brokeWide}
            disabled={busy === "brokeWide"}
            onChange={(on) => save("brokeWide", { brokeWide: on })}
          />
          <Toggle
            label="An ending arrives"
            hint="Only that one did. The shield keeps how it ends until you get there."
            checked={s.ending}
            disabled={busy === "ending"}
            onChange={(on) => save("ending", { ending: on })}
          />
          <Toggle
            label="New stories"
            hint="Every story ingest finds, not just ones you follow. Backfills arrive as a digest."
            checked={s.newStories}
            disabled={busy === "newStories"}
            onChange={(on) => save("newStories", { newStories: on })}
          />
        </div>
        <p className="m-0 text-[12.5px] text-bone-3">
          Each story you follow can override these from its page.
        </p>
      </Section>

      <QuietHours
        start={s.quiet.start}
        end={s.quiet.end}
        timeZone={s.quiet.timeZone}
        busy={busy === "quiet"}
        onSave={(patch) => save("quiet", patch)}
      />

      <ThisDevice
        configured={view.pushConfigured}
        publicKey={view.vapidPublicKey}
        devices={view.devices}
        harkOnly={view.harkConfigured && s.harkEnabled && !s.pushAlso}
        run={run}
        busy={busy}
        setNotice={setNotice}
      />

      {view.isOwner && (
        <Section
          id="hark-title"
          title="Hark"
          lede="Your phone, by webhook: new stories and your followed stories' alerts, as the owner."
        >
          {view.harkConfigured ? (
            <>
              <Toggle
                label="Send to Hark"
                checked={s.harkEnabled}
                disabled={busy === "harkEnabled"}
                onChange={(on) => save("harkEnabled", { harkEnabled: on })}
              />
              <Toggle
                label="Digests only"
                hint="Never a notice per story: at most two digests a day. Otherwise up to three stories go out on their own each run, ten a day, and backfills always digest."
                checked={s.digestOnly}
                disabled={busy === "digestOnly" || !s.harkEnabled}
                onChange={(on) => save("digestOnly", { digestOnly: on })}
              />
              <Toggle
                label="Also send to this browser"
                hint="Off, your alerts arrive by Hark only. On, every browser where you've turned alerts on gets them too."
                checked={s.pushAlso}
                disabled={busy === "pushAlso" || !s.harkEnabled}
                onChange={(on) => save("pushAlso", { pushAlso: on })}
              />
              <button
                type="button"
                className="btn btn-sm"
                disabled={busy === "testHark" || !s.harkEnabled}
                onClick={() =>
                  void run("testHark", async () => {
                    const r = await sendTestHark();
                    setNotice(r.ok ? "Sent to Hark." : null);
                    if (!r.ok) throw new Error(r.error ?? "Hark test failed.");
                  })
                }
              >
                <Send className="h-3.5 w-3.5" aria-hidden /> Send a test to Hark
              </button>
            </>
          ) : (
            <p className="m-0 text-sm text-bone-3">
              Not connected. Set the <code>HARK_WEBHOOK_URL</code> Worker secret to your Hark
              service’s webhook.
            </p>
          )}
        </Section>
      )}

      <Section id="shield-settings-title" title="Spoiler shield">
        <Toggle
          label="Shield on everywhere"
          hint="Seals anything past your place in a story. Each story can keep its own setting."
          checked={view.shieldDefault}
          disabled={busy === "shield"}
          onChange={(on) => void run("shield", () => setShieldDefaultFn({ data: on }))}
        />
      </Section>

      <Section id="account-title" title="Account">
        <p className="m-0 text-bone-2">
          {user.name} · <span className="text-bone-3">{user.email}</span>
        </p>
        <button
          type="button"
          className="btn"
          disabled={busy === "signout"}
          onClick={() =>
            void run("signout", () =>
              signOutOfThisDevice(async () => {
                // Detach this device first, while still signed in: its alerts
                // are this reader's.
                const endpoint = await disableDevicePush();
                if (endpoint) await unsubscribePush({ data: endpoint });
              }),
            )
          }
        >
          <LogOut className="h-4 w-4" aria-hidden /> Sign out of this device
        </button>
        <p className="m-0 text-[12.5px] text-bone-3">
          Signing out also stops alerts to this device and clears what this browser kept.
        </p>
      </Section>
    </div>
  );
}

function QuietHours({
  start,
  end,
  timeZone,
  busy,
  onSave,
}: {
  start: number | null;
  end: number | null;
  timeZone: string | null;
  busy: boolean;
  onSave: (patch: AlertSettingsPatch) => void;
}) {
  const [from, setFrom] = useState(hhmm(start));
  const [to, setTo] = useState(hhmm(end));
  const [zone, setZone] = useState(timeZone ?? "UTC");
  // The browser knows where the reader is; the server only stores it.
  useEffect(() => setZone(Intl.DateTimeFormat().resolvedOptions().timeZone), []);
  const on = start !== null && end !== null;
  return (
    <Section
      id="quiet-title"
      title="Quiet hours"
      lede="Nothing arrives in this window; it waits until the window ends."
    >
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs text-bone-2">
          <span className="label mb-1 block">From</span>
          <input
            type="time"
            className="field !w-36"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label className="text-xs text-bone-2">
          <span className="label mb-1 block">Until</span>
          <input
            type="time"
            className="field !w-36"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
        <button
          type="button"
          className="btn btn-sm"
          disabled={busy || !from || !to}
          onClick={() => onSave({ quietStart: from, quietEnd: to, timeZone: zone })}
        >
          Save
        </button>
        {on && (
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy}
            onClick={() => {
              setFrom("");
              setTo("");
              onSave({ quietStart: null, quietEnd: null });
            }}
          >
            No quiet hours
          </button>
        )}
      </div>
      <p className="m-0 text-[12.5px] text-bone-3">
        {on
          ? `Quiet ${hhmm(start)}–${hhmm(end)}, ${(timeZone ?? "UTC").replace(/_/g, " ")} time.`
          : `No quiet hours. Times are in ${zone.replace(/_/g, " ")} time.`}
        {on &&
          timeZone !== zone &&
          ` Saving again uses this device's zone, ${zone.replace(/_/g, " ")}.`}
      </p>
    </Section>
  );
}

const DEVICE_COPY: Record<DevicePushState, string> = {
  unsupported:
    "This browser can't receive push alerts. On iPhone, add CrimeWeb to your Home Screen first.",
  "no-worker": "Push alerts work in the installed app and the live site, not in this preview.",
  denied: "Notifications are blocked for CrimeWeb in this browser's settings.",
  off: "Alerts are off on this device.",
  on: "Alerts arrive on this device.",
};

function ThisDevice({
  configured,
  publicKey,
  devices,
  harkOnly,
  run,
  busy,
  setNotice,
}: {
  configured: boolean;
  publicKey: string | null;
  devices: number;
  harkOnly: boolean;
  run: (key: string, fn: () => Promise<unknown>) => Promise<void>;
  busy: string | null;
  setNotice: (s: string | null) => void;
}) {
  const [device, setDevice] = useState<{ state: DevicePushState; endpoint: string | null } | null>(
    null,
  );
  const refresh = () => void devicePushState().then(setDevice);
  useEffect(refresh, []);

  return (
    <Section
      id="device-title"
      title="This device"
      lede={`Web Push, to ${devices === 0 ? "no devices yet" : devices === 1 ? "one device" : `${devices} devices`} of yours.`}
    >
      {!configured ? (
        <p className="m-0 text-sm text-bone-3">
          Web Push isn’t set up on this deployment (the VAPID keys are missing).
        </p>
      ) : (
        <>
          <p className="m-0 flex items-center gap-2 text-[15px] text-bone">
            <BellRing className="h-4 w-4 text-sodium" aria-hidden />
            {device ? DEVICE_COPY[device.state] : "Checking this device…"}
          </p>
          {harkOnly && (
            <p className="m-0 text-[12.5px] text-bone-3">
              Your alerts go to Hark. Turn on “Also send to this browser” under Hark to get them
              here too; test pushes always arrive.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {device?.state === "off" && publicKey && (
              <button
                type="button"
                className="btn btn-sm btn-sodium"
                disabled={busy === "device"}
                onClick={() =>
                  void run("device", async () => {
                    await subscribePush({ data: await enableDevicePush(publicKey) });
                    refresh();
                  })
                }
              >
                Turn on alerts here
              </button>
            )}
            {device?.state === "on" && (
              <button
                type="button"
                className="btn btn-sm"
                disabled={busy === "device"}
                onClick={() =>
                  void run("device", async () => {
                    const endpoint = await disableDevicePush();
                    if (endpoint) await unsubscribePush({ data: endpoint });
                    refresh();
                  })
                }
              >
                Turn off alerts here
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy === "testPush" || devices === 0}
              onClick={() =>
                void run("testPush", async () => {
                  const r = await sendTestPush();
                  if (r.error && r.sent === 0) throw new Error(r.error);
                  setNotice(
                    `Test sent to ${r.sent} of ${r.devices} device${r.devices === 1 ? "" : "s"}.`,
                  );
                })
              }
            >
              <Send className="h-3.5 w-3.5" aria-hidden /> Send a test
            </button>
          </div>
        </>
      )}
    </Section>
  );
}
