# Rozhraní pro volitelnou online AI

Aplikace očekává HTTPS endpoint přijímající `POST` s hlavičkou `Content-Type: application/json`. Volitelně posílá `Authorization: Bearer <token>`.

## Příklad požadavku

```json
{
  "schemaVersion": 1,
  "locale": "cs-CZ",
  "task": "Vysvětli zadané zdravotní výsledky...",
  "question": "Co je v těchto výsledcích důležité?",
  "observations": [
    {
      "kind": "laboratory",
      "name": "Cholesterol",
      "value": "6,2",
      "numericValue": 6.2,
      "unit": "mmol/l",
      "referenceMin": 2.9,
      "referenceMax": 5.0,
      "observedAt": "2026-07-15T00:00:00Z"
    }
  ],
  "alerts": [],
  "safetyInstructions": ["Nevytvářej diagnózu pouze z laboratorních hodnot."]
}
```

## Doporučená odpověď

```json
{
  "answer": "Hodnota je nad referenční mezí uvedenou v dokumentu...",
  "confidence": "střední",
  "sources": [
    {
      "title": "Název použitého odborného zdroje",
      "url": "https://example.org/source"
    }
  ]
}
```

Pole `sources` může být prázdné. Aplikace umí jako nouzovou variantu převzít text i z běžných polí `answer`, `output_text`, `result`, `response`, `text` nebo `content`.

## Bezpečné nasazení

- používat pouze HTTPS,
- API klíč skutečného AI poskytovatele držet na serveru, ne v aplikaci,
- omezit token na konkrétního uživatele a rate limit,
- neuchovávat požadavky ani odpovědi, pokud to není nezbytné,
- vracet zdroje a jasně oddělovat fakta od interpretace,
- nevydávat doporučení ke změně léčby.
