"use client";

import { useId, useState } from "react";
import { toast } from "sonner";
import { LockKeyhole } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  SettingsResponseSchema,
  UpdateSettingResponseSchema,
  type SettingItem,
} from "@/src/contracts/api";
import { api, facilityPath, PanelApiError, type FieldErrors } from "./api";
import {
  conflictMessage,
  draftToSetting,
  isPlanData,
  settingToDraft,
  validateDraft,
  type SettingsDraft,
} from "./settings-values";
import { DraftFields } from "./settings-fields";
import { useResource } from "./use-resource";
import {
  EmptyState,
  ErrorState,
  FacilityHeading,
  FacilityNav,
  LoadingState,
} from "./shared";

function SettingEditor({
  item,
  initial,
  id,
  refresh,
}: {
  item: SettingItem;
  initial: SettingsDraft;
  id: string;
  refresh: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState<unknown>();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [conflicted, setConflicted] = useState(false);
  const prefix = useId();
  async function save(event: React.FormEvent) {
    event.preventDefault();
    const validation = validateDraft(draft, item.limits);
    setErrors(validation);
    setError(undefined);
    if (Object.keys(validation).length) return;
    setBusy(true);
    try {
      const result = await api(
        `${facilityPath(id)}/settings/${encodeURIComponent(item.key)}`,
        UpdateSettingResponseSchema,
        {
          method: "PUT",
          body: JSON.stringify({
            value: draftToSetting(draft),
            expectedVersion: item.version,
          }),
        },
      );
      setSaved(true);
      toast.success(
        result.conflicts > 0
          ? conflictMessage(result.conflicts)
          : "Ustawienie zapisane",
      );
      refresh();
    } catch (error) {
      setError(error);
      if (error instanceof PanelApiError) {
        setErrors(error.fieldErrors);
        setConflicted(error.code === "setting_version_conflict");
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={save} className="space-y-4">
      <fieldset
        disabled={!item.editable || busy || saved || conflicted}
        className="min-w-0 space-y-3 [&_input:disabled]:bg-muted [&_input:disabled]:opacity-100"
      >
        <legend className="sr-only">{item.label}</legend>
        <DraftFields
          item={item}
          draft={draft}
          setDraft={setDraft}
          errors={errors}
          prefix={prefix}
        />
      </fieldset>
      {errors.value && (
        <p role="alert" className="text-sm text-destructive">
          {errors.value.join(" ")}
        </p>
      )}
      {error !== undefined && (
        <ErrorState error={error} retry={conflicted ? refresh : undefined} />
      )}
      {item.editable ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <span className="text-xs text-muted-foreground">
            Wersja {item.version}
            {item.limits?.min !== undefined && ` · min. ${item.limits.min}${item.type === "duration" ? " min" : ""}`}
            {item.limits?.max !== undefined &&
              ` · maks. ${item.limits.max}${item.type === "duration" ? " min" : ""}`}
          </span>
          <Button
            type="submit"
            className="h-12 px-6"
            disabled={busy || saved || conflicted}
          >
            {busy ? "Zapisywanie…" : saved ? "Zapisano" : "Zapisz zmiany"}
          </Button>
        </div>
      ) : (
        <p className="flex items-center gap-2 rounded-lg bg-muted p-3 text-sm">
          <LockKeyhole className="size-4 shrink-0" aria-hidden />
          To ustawienie zmienia{" "}
          {item.owner === "school" ? "szkoła" : "operator MOSiR"}.
        </p>
      )}
    </form>
  );
}

export function SettingCard({
  item,
  id,
  refresh,
}: {
  item: SettingItem;
  id: string;
  refresh: () => void;
}) {
  let initial: SettingsDraft;
  try {
    initial = settingToDraft(item);
  } catch {
    return (
      <Card className="p-6">
        <h2 className="mk-heading text-xl">{item.label}</h2>
        <p role="alert" className="text-sm text-destructive">
          Wartość ustawienia ma nieobsługiwany format. Odśwież dane lub
          skontaktuj się z operatorem.
        </p>
      </Card>
    );
  }
  return (
    <Card className="min-w-0 gap-5 p-4 sm:p-6">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="mk-heading text-xl">{item.label}</h2>
          <span className="rounded-full bg-secondary px-3 py-1 text-xs">
            {item.owner === "school" ? "Szkoła" : "MOSiR"}
          </span>
        </div>
        {item.help && (
          <p className="mt-2 text-sm text-muted-foreground">{item.help}</p>
        )}
      </div>
      <SettingEditor item={item} initial={initial} id={id} refresh={refresh} />
    </Card>
  );
}

export function SettingsScreen({ id }: { id: string }) {
  const resource = useResource(
    `${facilityPath(id)}/settings`,
    SettingsResponseSchema,
  );
  return (
    <>
      <FacilityHeading id={id} title="Ustawienia obiektu">
        <p className="text-muted-foreground">
          Szkoła zarządza swoim czasem. MOSiR ustala dostępność i ceny po
          lekcjach.
        </p>
      </FacilityHeading>
      <FacilityNav id={id} active="ustawienia" />
      {resource.loading && <LoadingState />}
      {resource.error !== undefined && (
        <ErrorState error={resource.error} retry={resource.refresh} />
      )}
      {resource.data?.items.filter((item) => !isPlanData(item.key)).length === 0 && (
        <EmptyState>Ten obiekt nie ma jeszcze ustawień.</EmptyState>
      )}
      <div className="max-w-4xl space-y-6">
        {resource.data?.items.filter((item) => !isPlanData(item.key)).map((item) => (
          <SettingCard
            key={`${id}-${item.key}-${item.version}`}
            item={item}
            id={id}
            refresh={resource.refresh}
          />
        ))}
      </div>
    </>
  );
}
