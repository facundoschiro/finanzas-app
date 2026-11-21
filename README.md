# Finanzas Personales y en Pareja (PWA)

Aplicación web progresiva (**Next.js App Router + TypeScript + Tailwind CSS + Recharts + Supabase**) para gestionar finanzas personales y compartidas en pareja con infraestructura **$0/mes**.

## Características Principales

- **Presupuesto Inverso (*Pay Yourself First*):** Separa `AHORRO` de `EGRESO` para no distorsionar los gastos del mes y calcula los techos disponibles automáticamente.
- **Matriz 2×2 + Modo "Ajuste de Cinturón":** Clasifica cada gasto en Fijo/Variable × Necesario/Evitable y permite aislar gastos evitables ordenados de mayor a menor.
- **Multi-Workspace (`PERSONAL` + `SHARED`):** Espacios aislados con RLS en Supabase, **Aporte Atómico al Fondo Común** (`linked_transaction_id`), **Reintegros Duales** (`DESDE_POZO` 100% vs. `ENTRE_MIEMBROS` según `%`), **Pozo Acumulado Histórico** y **Cajitas (`savings_goals`)**.
- **Tarjetas, Cuotas y Calculadora "¿Cuotas o Contado?":** Imputación automática por `dia_cierre_habitual` con **primer resumen editable**, sellado de `fx_rate_snapshot` al pagar el resumen y proyección a 12 meses.
- **Reducción de Fricción:** **Arqueo de Efectivo** en 1 clic (`/arqueo`), **Bot de Telegram** (enrutamiento privado vs. grupo, Inline Keyboards, parser multimodal opcional con **Gemini 2.5 Flash Free Tier**) y **Exportador de Radiografía IA (`.md`)** + **CSV**.

---

## Puesta en Marcha Local (Modo Demo inmediato)

```bash
npm install
npm run dev
```

Abrí `http://localhost:3000`. Sin configurar variables de entorno, la app funciona en **Modo Demo Interactivo** persistido en tu navegador.

---

## Conectar a Producción ($0/mes)

### 1. Supabase (Base de Datos + Auth + RLS)
1. Creá un proyecto gratuito en [Supabase](https://supabase.com).
2. Abrí el **SQL Editor** y ejecutá completo el archivo [`supabase/migrations/0001_initial_schema.sql`](./supabase/migrations/0001_initial_schema.sql).
3. Copiá `.env.example` a `.env.local` y completá:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`

### 2. Bot de Telegram + Gemini Multimodal (Opcional $0/mes)
1. Hablale a `@BotFather` en Telegram (`/newbot`) y guardá `TELEGRAM_BOT_TOKEN` y un `TELEGRAM_WEBHOOK_SECRET` aleatorio.
2. Opcional: Creá una API Key gratuita en [Google AI Studio](https://aistudio.google.com) para `GEMINI_API_KEY` (habilita notas de voz, fotos de tickets y comprobantes PDF/captura de Mercado Pago).
3. En Vercel, desplegá la app y registrá el webhook de Telegram:
   ```bash
   curl -X POST "https://api.telegram.org/bot<TU_TOKEN>/setWebhook" \
     -H "Content-Type: application/json" \
     -d '{"url":"https://<tu-app>.vercel.app/api/telegram/webhook","secret_token":"<TU_SECRET>"}'
   ```

### 3. Cron Diario en Vercel
`vercel.json` ya configura el único cron diario compatible con el Plan Hobby (`0 13 * * *` -> `/api/cron/daily`), que actualiza DolarApi (manteniendo activo Supabase Free), envía alertas de vencimientos a 48hs y clona gastos fijos el día 1 de cada mes. Agregá `CRON_SECRET` en las variables de entorno de Vercel.
