"""
Primer uso (revisión de 13/12/2026): que ningún paso parezca roto.
- Buscar en el catálogo algo que no está (Seiko) da un mensaje y dos salidas, nunca nada.
- El formulario abre arriba; al guardar con un error, lleva al campo y lo marca.
- Al pegar una ficha, el «Automático» por defecto no impide marcar «Cuarzo».
- Relojes sin foto distintos entre sí (color e iniciales).
- Aviso de copia desde el tercer reloj, con «Activar la nube» y «Descargar copia».
- Pro en prueba: dice «gratis hasta el … de 2027», no «activado, gracias».
- Ranking: «el más usado» con un solo reloj.

Uso (con la app en :8080):  python3 tests/e2e_firstrun.py
"""
import asyncio, os
from playwright.async_api import async_playwright

APP    = "http://localhost:8080/horlogerie/"
CHROME = os.environ.get("CHROME")
results = []

def check(name, cond, detail=''):
    results.append((name, bool(cond)))
    print(('  ✓ ' if cond else '  ✗ ') + name + (f'  [{detail}]' if detail and not cond else ''))

async def main():
    print("\n=== Primer uso: búsqueda, formulario, copia, Pro ===")
    async with async_playwright() as p:
        b = await (p.chromium.launch(executable_path=CHROME) if CHROME else p.chromium.launch())
        ctx = await b.new_context(locale="es-ES", viewport={"width": 412, "height": 800}, service_workers="block", bypass_csp=True)
        page = await ctx.new_page()
        errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        await page.goto(APP)
        await page.wait_for_function("typeof renderHome === 'function'")
        await page.evaluate("localStorage.setItem('rotor_prefs_v1', JSON.stringify({ lang: 'es', onboarded: true }))")
        await page.reload(); await page.wait_for_function("typeof renderHome === 'function'"); await page.wait_for_timeout(2200)
        await page.keyboard.press("Escape")

        # ── Búsqueda en el catálogo ──
        await page.evaluate("openAddModal()"); await page.wait_for_timeout(300)
        hint = await page.inner_text("#db-hint")
        check("la pista dice que el catálogo es pequeño y de microbrands", 'microbrands' in hint and '36' in hint, hint)
        check("el ejemplo de marca ya no es Seiko", 'Seiko' not in (await page.get_attribute("#f-brand", "placeholder")))
        await page.fill("#db-search-input", "Seiko 5"); await page.dispatch_event("#db-search-input", "input"); await page.wait_for_timeout(200)
        res = await page.inner_text("#db-search-results")
        check("«Seiko» sin resultados: lo dice y ofrece seguir", await page.is_visible("#db-search-results") and 'no está en el catálogo' in res and 'Añadir a mano' in res, res)
        await page.click("[data-db='manual']"); await page.wait_for_timeout(400)
        check("«Añadir a mano» lleva a la marca, ya escrita", await page.input_value("#f-brand") == 'Seiko'
              and await page.evaluate("document.activeElement?.id") == 'f-brand')
        await page.fill("#db-search-input", "Pagani"); await page.dispatch_event("#db-search-input", "input"); await page.wait_for_timeout(200)
        check("lo que sí está se sigue encontrando", await page.locator(".db-result-item").count() > 0)

        # ── Validación visible ──
        await page.fill("#f-brand", ""); await page.fill("#f-model", "")
        await page.click("#modal-save-btn"); await page.wait_for_timeout(500)
        check("sin marca: el campo queda marcado y enfocado", await page.evaluate(
            "document.getElementById('f-brand').classList.contains('field-error') && document.activeElement?.id === 'f-brand'"))
        await page.fill("#f-brand", "Casio")
        check("al escribir se quita la marca de error", not await page.evaluate("document.getElementById('f-brand').classList.contains('field-error')"))
        await page.evaluate("document.getElementById('f-maint').open = true")
        await page.fill("#f-model", "F-91W")
        await page.evaluate("document.getElementById('f-purchase-price').type = 'text'; document.getElementById('f-purchase-price').value = 'abc'")
        await page.click("#modal-save-btn"); await page.wait_for_timeout(500)
        check("precio mal escrito: marca ese campo", await page.evaluate("document.getElementById('f-purchase-price').classList.contains('field-error')"))
        check("Marca y Modelo marcados como obligatorios", await page.locator("label.form-req").count() == 2)

        # ── Abre siempre arriba ──
        await page.evaluate("document.getElementById('modal-sheet').scrollTop = 900; closeAddModal(); openAddModal()"); await page.wait_for_timeout(200)
        check("el alta abre arriba aunque antes se bajara", await page.evaluate("document.getElementById('modal-sheet').scrollTop") == 0)
        check("y sin marcas de error de la vez anterior", await page.locator("#add-modal .field-error").count() == 0)

        # ── Ficha pegada: el tipo por defecto no cuenta como dato ──
        await page.evaluate("importIntoWatchForm()"); await page.wait_for_timeout(300)
        await page.evaluate("document.querySelector('.imp-paste').open = true")
        await page.fill("#imp-text", "Movimiento: cuarzo\nDiámetro: 35 mm\nCristal: acrílico")
        await page.click("[data-act='read']"); await page.wait_for_timeout(500)
        tick = await page.evaluate("document.querySelector(\"input[data-key='type']\")?.checked")
        check("«Cuarzo» leído de la ficha viene marcado (el «Automático» era solo el valor por defecto)", tick is True, tick)
        await page.keyboard.press("Escape"); await page.evaluate("closeAddModal()")

        # ── Sin foto: cada reloj distinto ──
        await page.evaluate("""async () => {
          for (const [brand, model] of [['Marca Uno','Alfa'],['Otra Casa','Beta'],['Tercera','Gamma']])
            await addWatch({ brand, model, type: 'automatic' });
          showView('home'); renderHome();
        }"""); await page.wait_for_timeout(400)
        arts = await page.evaluate("[...document.querySelectorAll('#watches-grid .ph-art')].map(e => e.style.getPropertyValue('--chip') + '|' + e.querySelector('.ph-ini').textContent)")
        check("tres relojes sin foto: iniciales y al menos dos colores distintos", len(arts) == 3 and len({a.split('|')[0] for a in arts}) >= 2
              and {a.split("|")[1] for a in arts} == {"MA", "OB", "TG"}, str(arts))

        # ── Aviso de copia con 3 relojes ──
        rem = await page.inner_text("#backup-reminder")
        check("con 3 relojes y sin nube: aviso de copia", 'solo está en este dispositivo' in rem and 'Activar la nube' in rem and 'Descargar copia' in rem, rem)
        await page.click("#br-cloud"); await page.wait_for_timeout(400)
        check("«Activar la nube» lleva a Ajustes, al interruptor", await page.evaluate(
            "document.getElementById('view-settings').classList.contains('active') && document.activeElement?.id === 'cloud-toggle'"))

        # ── Pro en prueba ──
        await page.evaluate("""async () => {
          const b = await import('./js/billing.js');
          b.setProPromo(Date.parse('2027-12-31T23:59:59Z'));
          const s = await import('./js/modules/settings.js'); s.renderSettings?.();
          (await import('./js/modules/pro.js')).renderProCard();
        }"""); await page.wait_for_timeout(300)
        card = await page.inner_text("#pro-card")
        check("Ajustes: «gratis durante la prueba, hasta el 31 de diciembre de 2027»", '31 de diciembre de 2027' in card, card)
        await page.evaluate("openProSheet()"); await page.wait_for_timeout(600)
        sheet = await page.inner_text(".pro-sheet")
        check("el diálogo no dice «activado, gracias» si no has pagado", 'Gracias por apoyar' not in sheet and '2027' in sheet and 'no se borra nada' in sheet, sheet[:300])
        await page.keyboard.press("Escape")

        # ── Ranking en singular ──
        await page.evaluate("""async () => {
          const w = getWatches()[0]; const d = new Date(); d.setDate(d.getDate() - 2);
          addWearDays(w.id, d.getTime()); showView('history'); setHistoryMode('ranking');
        }"""); await page.wait_for_timeout(500)
        rk = await page.inner_text("#view-history")
        check("un solo reloj usado: «el más usado», no «los 1 más usados»", 'los 1 más' not in rk and 'el más usado' in rk, rk[:200])

        check("sin errores de JavaScript", not errs, errs[:3])
        await b.close()
    ok = sum(1 for _, c in results if c)
    print(f"--- {ok}/{len(results)} OK")
    raise SystemExit(0 if ok == len(results) else 1)

asyncio.run(main())
