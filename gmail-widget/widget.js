// Plain inbox: the latest threads of the Gmail inbox, unread marked with a blue dot, each row opens its thread.
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const system = ({ ground = { light: "#FFFFFF", dark: "#1F1F1F" }, well = { light: "#F4F4F4", dark: "#2C2C2C" }, ink = { light: "#1A1A1A", dark: "#EFEFEF" }, gray = { light: "#1A1A1AB3", dark: "#EFEFEFB3" }, accent = ink, muted = { light: "#1A1A1A9E", dark: "#EFEFEF8C" } } = {}) => {
  const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: ink, lineLimit: 1, ...o });
  return { ground, well, ink, gray, accent, muted, t, second: (s, font = 15, o = {}) => t(s, font, "regular", { color: gray, ...o }),
    hero: (label, value, font = 34, o = {}) => VStack({ align: "leading", spacing: 2 }, t(label, 15, "regular", { color: gray }), t(value, font, "bold", { contentTransition: "numericText", accentable: true, ...o })),
    root: { containerBackground: { linear: [ground, ground] }, tint: accent, color: ink, lineGap: 3, padding: 4, ...FULL } }; };

const BLUE = { light: "#1A5FD6", dark: "#7AA7FF" };
const { gray, muted, t, second, hero, root } = system({ ground: { light: "#FFFFFF", dark: "#15171A" }, ink: { light: "#1A1A1A", dark: "#ECEEF1" }, gray: { light: "#1A1A1AB3", dark: "#ECEEF1B3" }, muted: { light: "#1A1A1A9E", dark: "#ECEEF18C" }, accent: BLUE });

const DAY = 86400000;
const dayAt = (year, month, day) => Date.UTC(year, month - 1, day) / DAY;
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };
const dayOf = (when, zone) => {
  if (typeof when === "string" && /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/.test(when)) return dayAt(+when.slice(0, 4), +when.slice(5, 7), +when.slice(8, 10));
  if (typeof when === "number" && Math.abs(when) < 1e7) return when;
  const date = new Date(typeof when === "number" && when >= 1e9 && when < 4e9 ? when * 1000 : when ?? NaN), p = {};
  if (isNaN(date)) return NaN;
  for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date)) p[type] = +value;
  return dayAt(p.year, p.month, p.day);
};
const midnights = (now, n = 3) => Array.from({ length: n }, (_, i) => { const d = new Date(now); return { at: new Date(d.getFullYear(), d.getMonth(), d.getDate() + i + 1).getTime() + 1000, state: {} }; });

const EVERY = 15, LATE = (EVERY - 1) * 60000, MAX = 30;
const str = v => (typeof v === "string" ? v : "");
// Rows open the thread in the Gmail app through a redirect page; the thread id rides in the #fragment.
const APP = "https://itsjeffphillips.github.io/tmp-photo-edit/gmail/#";

// The newest message of each thread: who, what, when, unread. Gmail answers {} for an empty inbox.
const threadsOf = r => {
  const d = r.data;
  if (d && typeof d === "object" && !Array.isArray(d) && Object.keys(d).length === 0) return [];
  if (!d || !Array.isArray(d.threads)) throw new Error("search_threads gave another shape");
  return d.threads.filter(x => x && x.id).slice(0, MAX).map(x => {
    const ms = Array.isArray(x.messages) ? x.messages : [], m = ms[ms.length - 1] || {};
    const email = str(m.sender), names = Array.isArray(m.addressDisplayNames) ? m.addressDisplayNames : [];
    const hit = names.find(a => a && a.emailAddress === email);
    const labels = ms.flatMap(y => (y && Array.isArray(y.labelIds) ? y.labelIds : []));
    return { id: String(x.id), from: str(hit && hit.displayName) || email || "Unknown sender",
      subject: str(m.subject) || "(no subject)", at: Date.parse(str(m.date)) || 0,
      unread: labels.includes("UNREAD"), n: typeof x.messageCount === "number" ? x.messageCount : 1,
      url: /^[0-9a-f]{8,24}$/i.test(String(x.id)) ? APP + String(x.id) : "https://mail.google.com/mail/u/0/#inbox" };
  });
};

widget = {
  layout: 2,
  initialState: { mails: [], unread: null, total: null, at: 0 },
  refreshMinutes: EVERY,
  leftOut: { small: ["refresh"] },
  async load(ctx) {
    const r = await connector.call("search_threads", { query: "in:inbox", pageSize: MAX, view: "THREAD_VIEW_SUMMARY" });
    ctx.state.mails = threadsOf(r);
    try {
      const l = await connector.call("list_labels", {}), labels = l.data && Array.isArray(l.data.labels) ? l.data.labels : [];
      const inbox = labels.find(x => x && x.labelId === "INBOX");
      ctx.state.unread = inbox && typeof inbox.threadsUnread === "number" ? inbox.threadsUnread : null;
      ctx.state.total = inbox && typeof inbox.threadsTotal === "number" ? inbox.threadsTotal : null;
    } catch (e) { ctx.state.unread = null; ctx.state.total = null; }
    ctx.state.at = ctx.now;
  },
  timeline(ctx) { return midnights(ctx.now, 2); },
  actions: {
    async refresh(ctx) { await widget.load(ctx); },
  },
  render(ctx) {
    const f = ctx.family, s = ctx.state, H = ctx.height, small = f === "small", tall = f === "large" || f === "extraLarge";
    const LEFT = { maxWidth: "infinity", frameAlign: "leading" };
    const failed = !!ctx.loadError && ctx.now - s.at > LATE;
    const again = small ? null : Button({ action: "refresh" }, Icon("arrow-clockwise", { label: "Refresh", font: 17, color: gray, width: 32, height: 32, frameAlign: "trailing" }));
    const unread = typeof s.unread === "number" ? s.unread : s.mails.filter(m => m.unread).length;

    if (!s.mails.length) {
      const [label, big, icon] = failed ? ["Gmail inbox", "No mail now", "cloud-slash"] : !s.at ? ["Gmail inbox", "Opening", "envelope"] : ["Gmail inbox", "Inbox zero", "check-circle"];
      return ZStack({ ...root, align: "topTrailing" },
        VStack({ align: "leading", spacing: 0, ...FULL, frameAlign: "topLeading" },
          Icon(icon, { font: tall ? 48 : 34, style: "duotone", color: BLUE, fill: { light: "#1A5FD633", dark: "#7AA7FF40" } }),
          Spacer({ minLength: 0 }),
          hero(label, big, small ? 17 : 28)),
        again);
    }

    const today = dayOf(ctx.now, ctx.timeZone), h12 = ctx.units && ctx.units.hours === 12;
    const when = m => { if (!m.at) return ""; const d = dayOf(m.at, ctx.timeZone);
      if (d === today) return formatOf(ctx.locale, { timeZone: ctx.timeZone, hour: "numeric", minute: "2-digit", hour12: h12 }).format(new Date(m.at));
      if (today - d < 7 && d < today) return formatOf(ctx.locale, { timeZone: ctx.timeZone, weekday: "short" }).format(new Date(m.at));
      return formatOf(ctx.locale, { timeZone: ctx.timeZone, month: "short", day: "numeric" }).format(new Date(m.at)); };

    const size = tall ? 15 : 13, gap = size > 13 ? 6 : 4;
    const n = small ? 1 : f === "medium" ? 2 : f === "large" ? 4 : 6;
    const rh = Math.floor((H - 40 - 32) / n);
    const dot = m => Circle({ fill: BLUE, width: 8, height: 8, hidden: !m.unread, label: "Unread" });
    const name = (m, sz) => t(m.from, sz, m.unread ? "semibold" : "regular", { privacy: true, lineLimit: 1, ...LEFT });
    const row = m => small
      ? VStack({ align: "leading", spacing: 0, height: rh, ...LEFT, frameAlign: "topLeading" },
          Link(m.url, HStack({ spacing: 6, height: 32, ...LEFT }, name(m, 13), dot(m))),
          second(m.subject, 13, { privacy: true, lineLimit: 2, textAlign: "leading", ...LEFT }),
          Spacer({ minLength: 0 }),
          t(when(m), 13, "regular", { color: muted }))
      : Link(m.url, VStack({ align: "leading", spacing: gap, height: rh, ...LEFT, frameAlign: "topLeading" },
          HStack({ spacing: 8, align: "top", ...LEFT }, name(m, size),
            t(when(m), size, "regular", { color: muted, fixedSize: true, monospacedDigit: true }), dot(m)),
          second(m.subject, size, { privacy: true, lineLimit: rh >= (size > 13 ? 66 : 58) ? 2 : 1, textAlign: "leading", ...LEFT })));

    const title = small ? (unread > 0 ? unread + " new" : "Inbox")
      : "Inbox" + (unread > 0 ? " · " + unread + " unread" : typeof s.total === "number" ? " · " + s.total + " total" : "");
    const head = Header({ height: 32, padding: { trailing: small ? 0 : 32 } }, t(title, small ? 15 : 17, "semibold", { minScale: 0.8, contentTransition: "numericText", accentable: true, ...LEFT }));
    return ZStack({ ...root, align: "topTrailing" },
      List({ id: "mails", spacing: 0 }, head, s.mails.map(row)),
      again);
  },
};
