-- Data only: preserve every setting value, version, author and timestamp.
-- The schema calls this history table setting_value (not setting_version).
UPDATE setting_value SET key = 'godziny_dostepnosci' WHERE key = 'godziny_operatora';
--> statement-breakpoint
-- Compiled plans are persisted JSON, so changing the bridge alone would leave
-- existing facilities reading the old key and the old built-in ownership.
UPDATE plan_version
SET compiled = jsonb_set(
  jsonb_set(
    compiled,
    '{settings}',
    (SELECT jsonb_object_agg(
      CASE WHEN key = 'godziny_operatora' THEN 'godziny_dostepnosci' ELSE key END,
      CASE
        WHEN key IN ('godziny_operatora', 'godziny_dostepnosci', 'przerwy_serwisowe', 'cennik', 'czas_na_platnosc', 'dlugosc_pinu')
        THEN value || jsonb_build_object('owner', 'school', 'key', CASE WHEN key = 'godziny_operatora' THEN 'godziny_dostepnosci' ELSE key END)
        ELSE value
      END
    ) FROM jsonb_each(compiled->'settings'))
  ),
  '{calendar,operatorHoursSettingKey}', '"godziny_dostepnosci"'
)
WHERE compiled->'settings' ? 'godziny_operatora' OR compiled->'settings' ? 'godziny_dostepnosci';
--> statement-breakpoint
UPDATE plan_version
SET compiled = jsonb_set(
  compiled, '{dsl,schedules}',
  (compiled#>'{dsl,schedules}') || jsonb_build_object(
    'opening_hours', (compiled#>'{dsl,schedules,opening_hours}') || '{"owner":"school","settingKey":"godziny_dostepnosci"}'::jsonb,
    'maintenance', (compiled#>'{dsl,schedules,maintenance}') || '{"owner":"school","label":"Przerwy serwisowe"}'::jsonb
  )
)
WHERE compiled#>'{dsl,schedules}' ?& ARRAY['opening_hours', 'maintenance'];
