# Atelier d'aménagement

Logiciel d'aménagement intérieur : plan 2D, vue 3D, bibliothèque de mobilier et chiffrage en direct. Il fonctionne dans le navigateur, sans compte ni serveur ; les projets restent sur l'appareil.

## Utiliser

- **En ligne** : https://k6vft5k7cw-glitch.github.io/logiciel-amenagement-interieur/ (une fois GitHub Pages activé, voir plus bas).
- **Hors ligne** : [télécharger le .zip](https://github.com/k6vft5k7cw-glitch/logiciel-amenagement-interieur/raw/main/docs/Atelier-amenagement.zip), l'extraire, puis double-cliquer sur `Atelier-amenagement.html`.

## Site public

Le dossier `docs/` contient la page d'accueil, l'application en un seul fichier (`app.html`) et le .zip. Pour l'activer : **Settings → Pages → Deploy from a branch → `main`, dossier `/docs` → Save**. Après une modification du code, `npm run site` reconstruit l'application et le .zip.

## Lancer depuis le code

Ouvrir `index.html` dans un navigateur, ou `npm start` puis http://localhost:8080. Aucune installation. Tests des calculs : `npm test` (Node 22).

## Fonctions

- **Plan** : pièces de toute forme (rectangle, L, T, U, pan coupé, tracé libre, angles ajoutés à la demande), murs et angles déplaçables, portes et fenêtres, outil « Diviser », cloisons libres, sélection multiple, copier-coller, cotes, mesure, aimantation aux murs et aux meubles, annulation.
- **Contrôles** : chevauchements, meuble qui traverse un mur ou gêne une porte, hauteur sous plafond, pièces superposées, fenêtre masquée.
- **Ameublement automatique** selon le type de pièce, sans doubler ce qui est déjà posé.
- **3D** : volumes aux dimensions du plan, meubles déplaçables, visite à hauteur d'œil, ambiance jour ou soir.
- **Budget** : fournitures, revêtements (métrés, chutes, conditionnements entiers), pose, remises par article, fournisseur ou globale, TVA, honoraires, aléas, livraison. Postes libres (électricité, plomberie, dépose…), prix et pose modifiables par ligne. Estimation imprimable et liste d'achats CSV.
- **Fournisseurs** : import Excel (.xlsx) ou CSV avec détection des colonnes, mobilier, revêtements, portes et fenêtres, mise à jour des prix par réimport, saisie manuelle.

## À savoir sur les prix

La bibliothèque livrée est **générique et ses prix, pose comprise, sont des ordres de grandeur** : ils ne viennent d'aucune enseigne. Les prix réels s'obtiennent en important un tarif fournisseur ou un flux d'affiliation, ou en saisissant le produit. L'interface distingue toujours prix indicatif, prix catalogue (daté) et prix saisi.

Les prix produits sont stockés TTC à 20 %, la pose en HT. Changer le taux de TVA recalcule le TTC à partir du HT.

## Code

| Fichier | Rôle |
| --- | --- |
| `js/catalog.js` | Bibliothèque générique et revêtements |
| `js/model.js` | Géométrie, contrôles, placement, chiffrage |
| `js/import.js` | Lecture des catalogues CSV |
| `js/xlsx.js` | Lecture des fichiers Excel |
| `js/kit.js` | Matières, mobilier 3D, vignettes et vues de dessus |
| `js/symbols.js`, `js/plan.js` | Dessin et édition 2D |
| `js/view3d.js` | Vue 3D (three.js, dans `vendor/`) |
| `js/panels.js`, `js/app.js` | Interface, historique, enregistrement |
