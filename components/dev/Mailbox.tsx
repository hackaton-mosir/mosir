"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { devApi } from "./api";
import { useDevQuery } from "./hooks";
import { linkifyMessage } from "./logic";
import { BusinessClock, DevPage, ErrorNotice, Panel, Timestamp } from "./shared";

export function Mailbox() {
  const inbox = useDevQuery(devApi.mailbox);
  const [selectedId, setSelectedId] = useState<string>();
  const messages = [...(inbox.data?.messages ?? [])].sort((a, b) => Date.parse(b.sentAt) - Date.parse(a.sentAt));
  const selected = messages.find((message) => message.id === selectedId) ?? messages[0];

  return <DevPage title="Poczta demo" description="Wiadomości wysłane przez system. Wybierz mail, aby odczytać PIN, bilet lub propozycje zmiany terminu.">
    <BusinessClock />
    <ErrorNotice error={inbox.error} retry={inbox.reload} />
    <div className="flex items-center justify-between gap-3"><p className="text-sm text-muted-foreground">Wiadomości: {messages.length} · odświeżanie co 2 s</p><Button variant="outline" className="min-h-11" onClick={inbox.reload}>Odśwież</Button></div>
    {inbox.loading && <p role="status">Pobieranie wiadomości…</p>}
    {inbox.data && messages.length === 0 && <Panel title="Skrzynka jest pusta"><p className="text-sm text-muted-foreground">Opłać rezerwację lub zmień jej termin. Wysłane wiadomości pojawią się tutaj.</p></Panel>}
    {messages.length > 0 && <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
      <section aria-label="Lista wiadomości" className="min-w-0 overflow-hidden rounded-xl border"><ul className="divide-y">
        {messages.map((message) => <li key={message.id}><button className={`w-full space-y-2 p-4 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${selected?.id === message.id ? "bg-muted" : "bg-card"}`} onClick={() => setSelectedId(message.id)} aria-pressed={selected?.id === message.id}>
          <p className="break-words text-sm font-semibold">{message.subject}</p><p className="break-all text-xs text-muted-foreground">Do: {message.to}</p><p className="text-xs text-muted-foreground"><Timestamp value={message.sentAt} /></p>
        </button></li>)}
      </ul></section>
      {selected && <Panel title={selected.subject}>
        <dl className="space-y-2 border-b pb-4 text-sm"><div><dt className="text-muted-foreground">Odbiorca</dt><dd className="break-all">{selected.to}</dd></div><div><dt className="text-muted-foreground">Wysłano</dt><dd><Timestamp value={selected.sentAt} /></dd></div></dl>
        <div className="whitespace-pre-wrap break-words text-sm leading-7 [overflow-wrap:anywhere]">{linkifyMessage(selected.body).map((part, index) => part.href
          ? <a key={index} href={part.href} className="rounded-sm font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring" rel="noreferrer">{part.text}</a>
          : <span key={index}>{part.text}</span>)}</div>
      </Panel>}
    </div>}
  </DevPage>;
}
