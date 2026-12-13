# art-construction-mcp

Read-only [Model Context Protocol](https://modelcontextprotocol.io) server with **Swiss construction calculators** by [Art Construction](https://art-construction.ch/outils/).
It lets AI assistants (Claude, Cursor, Perplexity for Mac and any MCP client) compute Swiss VAT, SIA 118 deadlines and retention, SIA 416 areas and ACIP price ranges **with the exact formulas of the free online tools**, and every answer links to the matching tool on art-construction.ch.

- **No network access, no AI API, no account, no key**: everything is computed locally from public data shipped with the package.
- **Read-only**: the server never writes files and has no side effects.
- **Same results as the website**: the formulas are taken from the online calculators and checked against their own code (reference cases in `test/cas-site.json`).

## Tools

| Tool | What it computes | Online tool |
|---|---|---|
| `swiss_vat_calculator` | VAT 8.1 % (or 2.6 / 3.8 %), excl. ↔ incl. VAT, VAT rounded to 5 centimes | [Calculateur TVA bâtiment](https://art-construction.ch/outils/gestion-flotte-fiscalite/calculateur-tva-construction-acomptes-retenue/) |
| `sia118_payment_claim` | Progress payment: discount, retention, prorata, cash discount, previous payments, VAT | same page |
| `sia118_retention_and_bond` | Retention (art. 150 SIA 118) and surety bond (art. 181) | [Cautionnement vs retenue](https://art-construction.ch/outils/contrats-juridique-sia-118/simulateur-cautionnement-retenue-garantie-sia-118/) |
| `sia416_areas_volumes` | Quick take-off: SIA 416 areas, SRE, IBUS, volume, SIA 116 cube | [Surfaces & volumes SIA 416](https://art-construction.ch/outils/ingenierie-physique-urbanisme/calculateur-surfaces-volumes-sia-416-sre-ibus/) |
| `sia118_quantity_variation` | Measured vs tendered quantity, ±20 % band (art. 86 SIA 118) | [Calculateur d'avenants](https://art-construction.ch/outils/contrats-juridique-sia-118/calculateur-avenant-variation-20-pourcent-sia-118/) |
| `sia118_defect_notice_deadlines` | Notice of defects (SIA 118 2-year period, CO 60 days since 2026), limitation 5/10 years | [Comparateur SIA 118 / CO 2026](https://art-construction.ch/outils/contrats-juridique-sia-118/comparateur-sia-118-code-obligations-2026/) |
| `legal_mortgage_deadline` | Builders' lien: 4-month deadline (art. 839 CC), reminders, 5 % interest | [Hypothèque légale](https://art-construction.ch/outils/contrats-juridique-sia-118/hypotheque-legale-artisans-delai-4-mois/) |
| `acip_price_ranges` | ACIP 2026 unit-price ranges by trade (lowest–highest of 26 cantons) | [Studio Devis trade pages](https://art-construction.ch/outils/studio-devis-suisse/) |
| `acip_daywork_rate` | Skilled-worker daywork rate, 21 trades × 26 cantons | [Indice ACIP](https://art-construction.ch/indice-acip/) |
| `find_tool` | Search the catalogue of 199 free Swiss construction tools | [All tools](https://art-construction.ch/outils/) |

Answers are written in French (the assistant translates them); trade, canton and tool searches also understand German, Italian and English words.

## Install

Requires Node.js 18 or later.

**Claude Desktop** (`claude_desktop_config.json`), **Cursor** (`.cursor/mcp.json`) and most MCP clients:

```json
{
  "mcpServers": {
    "art-construction": {
      "command": "npx",
      "args": ["-y", "art-construction-mcp"]
    }
  }
}
```

**Claude Code**:

```sh
claude mcp add art-construction -- npx -y art-construction-mcp
```

## Examples

- "What is the VAT on CHF 150,000 of construction work in Switzerland?" → `swiss_vat_calculator` → CHF 12,150.00, total CHF 162,150.00, with the link to the online calculator.
- "Work accepted on 15 March 2026 under SIA 118, defect found on 1 March 2028: until when can I give notice?" → `sia118_defect_notice_deadlines`.
- "Daywork rate of a painter in Geneva?" → `acip_daywork_rate` → CHF/h and the page https://art-construction.ch/indice-acip/cfc-285-peinture-geneve.

## Development

```sh
npm install
npm test
```

Figures are indicative and are not legal, tax or pricing advice. Data edition: ACIP 2026, Swiss VAT rates checked on 10 December 2026.

---

**FR** — Serveur MCP en lecture seule des calculateurs BTP suisses d'[Art Construction](https://art-construction.ch/outils/) : TVA 8,1 %, situations d'acompte, retenue et cautionnement SIA 118, délais des défauts (SIA 118 / CO 2026), hypothèque légale (art. 839 CC), métré SIA 416, variation de quantité (art. 86), fourchettes de prix et taux de régie ACIP 2026. Aucun appel réseau, aucune API d'IA, aucune clé ; chaque réponse renvoie à l'outil gratuit correspondant sur art-construction.ch.

License: MIT (code). Reference data © Art Construction, reusable with attribution.
