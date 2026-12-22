import {
  Banknote, Bell, Calendar, ChartLine, ChartPie, Check, CircleHelp, Clock, CreditCard, FileText, Folder, Gift, Globe, Heart, House, Inbox, Laptop, Leaf, Lightbulb, Link, Lock, Mail, MapPin, MessageSquare, Music, Package, Palette, Phone, Puzzle, Search, Settings, ShoppingCart, Smartphone, SquareCheckBig, Star, Tag, Target, TrendingUp, TriangleAlert, Trophy, User, Users, Wrench, Zap,
  type IconNode,
} from "lucide";

const GROUPS: [string, IconNode][] = [
  ["⚡", Zap], ["🔒🔐🛡🔑", Lock], ["📈", TrendingUp], ["📊", ChartLine], ["🥧", ChartPie], ["💰💵💸🤑", Banknote], ["💳", CreditCard],
  ["🏠🏡", House], ["📥", Inbox], ["📧✉📨📩", Mail], ["💬🗨💭", MessageSquare], ["📅🗓📆", Calendar], ["⏰⏱🕐⌛⏳🕒", Clock],
  ["⚙", Settings], ["🔧🛠🔨", Wrench], ["👤🧑👨👩", User], ["👥🤝🫂", Users], ["🔍🔎", Search], ["🔔", Bell], ["📁📂🗂", Folder],
  ["📄📝📃📋🧾", FileText], ["🌍🌎🌏🌐", Globe], ["🎯", Target], ["🎨", Palette], ["🛒🛍", ShoppingCart], ["📦", Package],
  ["🔗", Link], ["🧩", Puzzle], ["💡", Lightbulb], ["📱", Smartphone], ["💻🖥", Laptop], ["📞☎", Phone], ["📍🗺", MapPin],
  ["🌱🌿🍃", Leaf], ["🎁", Gift], ["🏷", Tag], ["🏆🥇", Trophy], ["🎵🎶", Music], ["❤💖💜💙", Heart], ["✅☑", SquareCheckBig], ["✔", Check],
  ["⚠", TriangleAlert], ["❓", CircleHelp], ["⭐", Star],
];

/** Line icon for an emoji, or null where the emoji (rocket, sparkles, fire) carried no meaning. */
export function iconFor(emoji: string): IconNode | null {
  const base = [...emoji][0];
  return GROUPS.find(([set]) => [...set].includes(base))?.[1] ?? null;
}

export function iconElement(doc: Document, node: IconNode, size = 18): Element {
  const ns = "http://www.w3.org/2000/svg";
  const svg = doc.createElementNS(ns, "svg");
  const attrs = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", style: "display: block" };
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, String(v));
  for (const [tag, props] of node) {
    const child = doc.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(props)) if (k !== "key") child.setAttribute(k, String(v));
    svg.append(child);
  }
  return svg;
}
