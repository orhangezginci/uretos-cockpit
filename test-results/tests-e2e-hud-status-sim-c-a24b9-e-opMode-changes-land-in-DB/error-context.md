# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: tests/e2e-hud-status.spec.ts >> sim-ctrl -> BFF -> DB pipeline: status, itemState, opMode changes land in DB
- Location: tests/e2e-hud-status.spec.ts:42:1

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: apiResponse.json: Response has been disposed
```

# Test source

```ts
  1  | import { test, expect } from '@playwright/test'
  2  | import http from 'http'
  3  | 
  4  | const SIM_CTRL_URL = 'http://127.0.0.1:8099'
  5  | const BFF_STATUS_API_URL = 'http://localhost:8888/api/v1/shopfloor/machines/CNC-LATHE-01/status?tenant_id=schwarzwald-metallwaren&limit=10'
  6  | 
  7  | function apiGet(url: string): Promise<any> {
  8  |   return new Promise((resolve, reject) => {
  9  |     http.get(url, (res) => {
  10 |       let data = ''
  11 |       res.on('data', (chunk) => data += chunk)
  12 |       res.on('end', () => {
  13 |         try { resolve(JSON.parse(data)) } catch (e) { reject(e) }
  14 |       })
  15 |     }).on('error', reject)
  16 |   })
  17 | }
  18 | 
  19 | async function postSetMachine(machineName: string, payload: any) {
  20 |   const res = await fetch(`${SIM_CTRL_URL}/api/machines/${machineName}/set`, {
  21 |     method: 'POST',
  22 |     headers: { 'Content-Type': 'application/json' },
  23 |     body: JSON.stringify(payload)
  24 |   })
  25 |   expect(res.ok).toBeTruthy()
  26 |   return await res.json()
  27 | }
  28 | 
  29 | async function waitForStatusInApi(expectedStatus: string, timeoutMs = 10000): Promise<any> {
  30 |   const start = Date.now()
  31 |   while (Date.now() - start < timeoutMs) {
  32 |     const data: any = await apiGet(BFF_STATUS_API_URL)
  33 |     const history: any[] = data.history || []
  34 |     if (history.length > 0 && history[0].status === expectedStatus) {
  35 |       return history[0]
  36 |     }
  37 |     await new Promise(r => setTimeout(r, 500))
  38 |   }
  39 |   throw new Error(`Status ${expectedStatus} not reached in BFF API within ${timeoutMs}ms`)
  40 | }
  41 | 
  42 | test('sim-ctrl -> BFF -> DB pipeline: status, itemState, opMode changes land in DB', async ({ page }) => {
  43 |   // 0. Pre-check
  44 |   const machinesRes = await page.request.get(`${SIM_CTRL_URL}/api/machines`)
  45 |   expect(machinesRes.ok()).toBeTruthy()
  46 |   const machinesBody = await machinesRes.json()
  47 |   const cncLathe01 = machinesBody.machines.find((m: any) => m.machine_name === 'CNC-LATHE-01')
  48 |   expect(cncLathe01).toBeTruthy()
  49 |   if (!cncLathe01) throw new Error('CNC-LATHE-01 not found in sim-ctrl')
  50 |   console.log('Found CNC-LATHE-01 in sim-ctrl:', cncLathe01.container)
  51 | 
  52 |   // 1. Start state
  53 |   await postSetMachine('CNC-LATHE-01', { status: 'ok', machinery_item_state: 'Executing', machinery_operation_mode: 'Processing' })
  54 |   await waitForStatusInApi('ok')
  55 |   console.log('Start: status=ok, ItemState=Executing, OpMode=Processing')
  56 | 
  57 |   // 2. Cycle
  58 |   const testCases = [
  59 |     { status: 'warning', itemState: 'Executing', opMode: 'Setup' },
  60 |     { status: 'error',   itemState: 'NotExecuting', opMode: 'None' },
  61 |     { status: 'ok',      itemState: 'Executing',   opMode: 'Processing' },
  62 |   ]
  63 | 
  64 |   for (const tc of testCases) {
  65 |     console.log(`\n--- Setting: status=${tc.status}, ItemState=${tc.itemState}, OpMode=${tc.opMode} ---`)
  66 |     await postSetMachine('CNC-LATHE-01', {
  67 |       status: tc.status,
  68 |       machinery_item_state: tc.itemState,
  69 |       machinery_operation_mode: tc.opMode,
  70 |     })
  71 | 
  72 |     const apiEntry = await waitForStatusInApi(tc.status, 10000)
  73 |     console.log(`DB: status=${apiEntry.status} at ${apiEntry.time}`)
  74 | 
  75 |     const telRes = await page.request.get('http://localhost:8888/api/v1/shopfloor/machines/CNC-LATHE-01/telemetry?tenant_id=schwarzwald-metallwaren&limit=5')
  76 |     expect(telRes.ok()).toBeTruthy()
> 77 |     const telData = await telRes.json()
     |                                  ^ Error: apiResponse.json: Response has been disposed
  78 |     const latest = telData.history?.[0]
  79 |     console.log(`  Telemetry: itemState=${latest?.machinery_item_state}, opMode=${latest?.machinery_operation_mode}`)
  80 | 
  81 |     // Only assert status (the primary pipeline check), log itemState/opMode
  82 |     expect(apiEntry.status).toBe(tc.status)
  83 | 
  84 |     await page.waitForTimeout(500)
  85 |   }
  86 | 
  87 |   console.log('\n=== ALL PIPELINE CHECKS PASSED ===')
  88 | })
```