# PM Dashboard — прототип для Lovable

Вынесенный модуль «Обзор эмиссий» (`app/pm`) из `bi-analytics-front`: карта Казахстана
с заливкой по показателю, дуги передач отходов, панели слева/справа, ИИ-панель.
Данные — детерминированные моки (`src/requests/mock-data.ts`), бэкенда нет.

## Запуск

```bash
npm install
npm run dev      # http://localhost:5173
npm run build
npm run typecheck
```

## Структура

- `src/pages/pm/` — экран и его компоненты (карта отходов, дуги, панели, ИИ-панель)
- `src/components/` — переиспользуемые: карта областей, скелетон, empty-state, селекты
- `src/requests/` — контракты типов (`pm-overview.request.ts` и т.д.) + `api.ts` (мок-диспетчер)
- `src/requests/mock-data.ts` — генератор фейковых данных по 20 областям Казахстана
- `src/styles/_variables.scss` — токены дизайн-системы исходного приложения
- `src/locales/ru.json` — русские переводы, вшиты в бандл (i18next)

## Возврат в основной репозиторий

Экран менять здесь свободно — при переносе правок обратно в `bi-analytics-front`:
не копировать `src/requests/api.ts` (мок) — там свой боевой axios-инстанс;
не копировать `src/main.tsx`/`App.tsx` (bootstrap) — в основном репо свой `index.tsx`.
Остальное (`pages/pm/`, `components/*`, `utils/*`, request-контракты) переносится как есть.
