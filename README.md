# Atelier d'aménagement

Logiciel d'aménagement intérieur : plan 2D, vue 3D, bibliothèque de mobilier et chiffrage en direct. Il fonctionne dans le navigateur, sans compte ni serveur ; les projets restent sur l'appareil.

## Utiliser

- **En ligne** : https://k6vft5k7cw-glitch.github.io/logiciel-amenagement-interieur/
- **Hors ligne** : [télécharger le .zip](https://github.com/k6vft5k7cw-glitch/logiciel-amenagement-interieur/raw/main/docs/Atelier-amenagement.zip), l'extraire, puis double-cliquer sur `Atelier-amenagement.html`.

## Site public

Le dossier `docs/` contient la page d'accueil, l'application en un seul fichier (`app.html`) et le .zip. Pour l'activer : **Settings → Pages → Deploy from a branch → `main`, dossier `/docs` → Save**. Après une modification du code, `npm run site` reconstruit l'application et le .zip.

## Lancer depuis le code

Ouvrir `index.html` dans un navigateur, ou `npm start` puis http://localhost:8080. Aucune installation. Tests des calculs : `npm test` (Node 22).

## Fonctions

- **Plan** : pièces de toute forme (rectangle, L, T, U, pan coupé, tracé libre, angles ajoutés à la demande), murs et angles déplaçables, portes et fenêtres, outil « Diviser », cloisons libres, sélection multiple, copier-coller, cotes, mesure, aimantation aux murs et aux meubles, annulation.
- **Plan existant** : photo (appareil du téléphone), image ou PDF, recadré et redressé. Les cotes, surfaces et noms écrits sont lus sur l'appareil (Tesseract) : l'échelle s'en déduit, sinon une mesure suffit. Les pièces fermées sont reconnues, nommées et ajustées aux cotes, toutes ensemble ou une par une, puis se corrigent comme les autres. Portes, fenêtres, baies et passages sont reconnus (vides dans les murs, battants, vitrages) et posés comme « déjà possédés » ; les murs gardent leur épaisseur, en plan et en 3D. Sur un PDF, les meubles et les textes sont mis à part, donc jamais pris pour des murs ; sur une image, les meubles en aplats de couleur sont effacés avant la lecture.
- **Meubler** : toutes les pièces d’un coup, ou une seule en la touchant.
- **Contrôles** : chevauchements, meuble qui traverse un mur ou gêne une porte, hauteur sous plafond, pièces superposées, fenêtre masquée.
- **Ameublement automatique** selon le type de pièce, sans doubler ce qui est déjà posé.
- **3D** : volumes aux dimensions du plan, meubles déplaçables, visite à hauteur d'œil, ambiance jour ou soir.
- **Budget** : fournitures, revêtements (métrés, chutes, conditionnements entiers), pose, remises par article, fournisseur ou globale, TVA, honoraires, aléas, livraison. Postes libres (électricité, plomberie, dépose…), prix et pose modifiables par ligne. Estimation imprimable et liste d'achats CSV.
- **Fournisseurs** : import Excel (.xlsx) ou CSV avec détection des colonnes, mobilier, revêtements, portes et fenêtres, mise à jour des prix par réimport, saisie manuelle.

## À savoir sur les prix

La bibliothèque livrée est **générique et ses prix, pose comprise, sont des ordres de grandeur** : ils ne viennent d'aucune enseigne. Les prix réels s'obtiennent en important un tarif fournisseur ou un flux d'affiliation, ou en saisissant le produit. L'interface distingue toujours prix indicatif, prix catalogue (daté) et prix saisi.

Les prix produits sont stockés TTC à 20 %, la pose en HT. Changer le taux de TVA recalcule le TTC à partir du HT.

## Catalogues mis à jour chaque semaine

Le lundi, `.github/workflows/catalogues.yml` relit les flux de produits des fournisseurs, met à jour prix et références et dépose le résultat sur la branche `catalogues`, que l'application consulte. Rien ne se passe tant qu'aucun flux n'est renseigné.

1. S'inscrire comme éditeur sur un réseau d'affiliation (Awin par exemple), demander l'accès aux enseignes voulues, puis créer pour chacune un flux CSV limité aux rayons maison, avec les colonnes nom, référence, catégorie, prix, devise, stock, dimensions, couleur et lien.
2. Dans GitHub : **Settings → Secrets and variables → Actions → New repository secret**, nom `FLUX_FOURNISSEURS`, une ligne par enseigne : `Nom de l'enseigne = https://adresse-du-flux`. Ces adresses contiennent une clé personnelle : ne les mettre nulle part ailleurs.
3. **Actions → Catalogues fournisseurs → Run workflow** pour un premier passage.

Garde-fous : un prix qui varie de plus de moitié attend d'être confirmé au passage suivant, comme un catalogue qui perd plus de la moitié de ses produits ; un flux en panne laisse l'ancien catalogue en place et le passage est signalé en échec. Jusqu'à 3 000 produits par enseigne. Les produits obtenus sont publics : vérifier que les conditions de chaque enseigne le permettent.

## Code

| Fichier | Rôle |
| --- | --- |
| `js/catalog.js` | Bibliothèque générique et revêtements |
| `js/model.js` | Géométrie, contrôles, placement, chiffrage |
| `js/import.js` | Lecture des catalogues CSV |
| `js/trace.js`, `js/cotes.js`, `js/scan.js` | Plan importé : redressement et reconnaissance des pièces ; lecture des cotes et échelle ; écrans |
| `js/feeds.js`, `scripts/catalogues.mjs` | Catalogues mis à jour chaque semaine |
| `js/xlsx.js` | Lecture des fichiers Excel |
| `js/kit.js` | Matières, mobilier 3D, vignettes et vues de dessus |
| `js/symbols.js`, `js/plan.js` | Dessin et édition 2D |
| `js/view3d.js` | Vue 3D (three.js, dans `vendor/`) |
| `js/panels.js`, `js/app.js` | Interface, historique, enregistrement |
