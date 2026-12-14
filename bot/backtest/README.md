# Backtests du robot « Vague »

Données : bougies 4 h de Binance (data.binance.vision), 20 cryptos, 2020 → 2026.

```
# télécharger les bougies dans bot/backtest/data (voir urls dans le README principal)
node bot/backtest/run.js      # résultats par période
node bot/backtest/yearly.js   # résultats année par année + variantes voisines
node bot/backtest/robust.js   # tests de solidité (frais doublés, sans les gagnantes, Monte-Carlo)
```
