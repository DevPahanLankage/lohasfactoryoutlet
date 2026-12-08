"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { commerceFetch } from "./client-api";
import type { notificationsSchema } from "../contracts";
import type { z } from "zod";
type Notifications = z.infer<typeof notificationsSchema>;
export function OrderNotifications() {
  const [data, setData] = useState<Notifications>({
      unread: 0,
      notifications: [],
    }),
    [sound, setSound] = useState(false),
    [message, setMessage] = useState("");
  const known = useRef(new Set<string>()),
    audio = useRef<AudioContext | null>(null);
  useEffect(() => {
    let active = true;
    const refresh = () =>
      void commerceFetch<Notifications>("/admin/api/commerce/notifications")
        .then((next) => {
          if (!active) return;
          const fresh = next.notifications.some(
            (n) => !known.current.has(n.id),
          );
          known.current = new Set(next.notifications.map((n) => n.id));
          setData(next);
          if (fresh && sound && audio.current) {
            const oscillator = audio.current.createOscillator(),
              gain = audio.current.createGain();
            oscillator.connect(gain);
            gain.connect(audio.current.destination);
            gain.gain.value = 0.06;
            oscillator.frequency.value = 660;
            oscillator.start();
            oscillator.stop(audio.current.currentTime + 0.15);
          }
        })
        .catch(() => {
          if (active)
            setMessage(
              "Alerts could not refresh. They will retry automatically.",
            );
        });
    refresh();
    const timer = setInterval(refresh, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [sound]);
  async function enable() {
    if (!audio.current) audio.current = new AudioContext();
    await audio.current.resume();
    setSound((v) => !v);
  }
  async function acknowledge(id: string) {
    try {
      setData(
        await commerceFetch<Notifications>(
          "/admin/api/commerce/notifications",
          { id },
        ),
      );
      setMessage("");
    } catch {
      setMessage("Acknowledgement failed. Please retry.");
    }
  }
  return (
    <section className="admin-card mb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">
          Order alerts · {data.unread} unread
        </h2>
        <button
          type="button"
          className="text-sm underline"
          aria-pressed={sound}
          onClick={() => void enable()}
        >
          {sound ? "Sound on" : "Enable notification sound"}
        </button>
      </div>
      <p className="mt-2 text-xs text-stone-500" role="status">
        {message || "Orders persist independently of these dashboard alerts."}
      </p>
      {data.notifications.length > 0 && (
        <ul className="mt-4 divide-y divide-stone-200">
          {data.notifications.map((n) => (
            <li
              key={n.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
            >
              <Link href={`/admin/orders/${n.order_id}`} className="underline">
                {n.order_number} · {n.event_key.replaceAll("_", " ")}
              </Link>
              <button
                type="button"
                onClick={() => void acknowledge(n.id)}
                className="text-xs underline"
              >
                Acknowledge
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
