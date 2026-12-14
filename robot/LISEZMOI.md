# Robot Vague — simulation de trading crypto (argent fictif)

Robot de suivi de tendance sur les cryptos, au comptant, sans levier. **Il ne passe aucun ordre réel** :
il rejoue les vrais prix publics de Bitvavo et montre ce qu'il aurait fait. Ce n'est pas un conseil, aucun gain n'est garanti.

## Utiliser le robot

- **En ligne** (le plus simple) : https://trading-ai-2027.github.io/mon-argent/robot/
  Sur iPhone : Safari → Partager → « Sur l'écran d'accueil ». Sur PC : Chrome → icône d'installation dans la barre d'adresse.
- **Sur ton PC, sans Internet pour la page** : ouvre `index.html` dans Chrome ou Edge (il faut Internet pour les prix).
  Les réglages restent dans ce navigateur.

## Ligne de commande (optionnel)

Installe Node.js 18 ou plus (https://nodejs.org), puis dans ce dossier :

```
node robot-cli.mjs 200 2026-12-01
```

= 200 € fictifs depuis le 1er décembre 2026. Avec `NTFY_TOPIC=ton-sujet`, le résumé part aussi en notification ntfy.

## Refaire les tests (backtests)

```
node backtest/telecharger.js   # télécharge 6 ans de prix Binance (environ 50 Mo)
node backtest/yearly.js        # résultats par année
node backtest/monthly.js       # mois par mois (crée backtest/mois.csv)
node backtest/verif.js         # walk-forward, robustesse ±20 %, Monte Carlo, comparaison, filtres
```

## Fichiers

| Fichier | Rôle |
| --- | --- |
| `engine.js` | Le moteur : règles d'achat et de vente, risque, statistiques. Le même code sert partout. |
| `index.html` | Le tableau de bord (suivi, écarts avec le test, test sur le passé, règles). |
| `robot-cli.mjs` | Version ligne de commande. |
| `backtest/` | Scripts de test sur l'historique. |

## Les règles en bref

1. Pas d'achat si le Bitcoin est sous ses moyennes 50 et 200 jours.
2. La crypto doit être en tendance haussière (prix > moyenne 50 j, moyenne 20 j > moyenne 50 j).
3. Signal : clôture au-dessus du plus haut des 20 derniers jours. Achat à l'ouverture du lendemain.
4. Stop à 2 × l'agitation moyenne (ATR), entre 3 et 15 % ; taille calculée pour risquer 1 % du capital ; 3 positions max.
5. Stop remonté au prix d'achat dès +1 fois le risque, puis stop suiveur.
6. Freins : −3 % par jour, pause à −7,5 % sur le mois, arrêt à −7,5 % au total, bouton pause.

Résultats du test juin 2020 → nov. 2026 (Binance, frais compris) : robot +307 %, pire baisse −26 %, Sharpe 1,02 ;
garder du Bitcoin +531 %, pire baisse −77 %, Sharpe 0,79. Le passé ne garantit rien.
