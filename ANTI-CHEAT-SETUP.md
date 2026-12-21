# AUTO CLICK — mise en place de l'anti-triche

## État important

Ces fichiers préparent le backend. **Ils ne sont pas actifs tant que le déploiement Firebase n'a pas été effectué.** Ne déploie pas encore les règles de base de données : le client actuel écrit toujours directement les scores et doit d'abord être migré vers les fonctions.

## Fonctions prévues

- `registerClicks` : accepte des lots bornés, applique une limite serveur de 20 clics par seconde et journalise les dépassements.
- `buyBoost` : vérifie et débite les 150 points côté serveur, puis active le boost de 10 minutes.
- `processBoost` : calcule la progression du boost à 10 clics/seconde à partir de l'heure du serveur.
- `getMySecurityStatus` : permet à un joueur de consulter ses propres alertes.
- `getAntiCheatDashboard` : réservé aux comptes portant le custom claim Firebase `admin: true`.

Les événements sont enregistrés dans `securityEvents/{uid}`; les compteurs d'alertes dans `securityFlags/{uid}`. Une alerte indique un comportement à examiner, pas une preuve automatique de triche.

## Migration obligatoire avant activation

Le fichier `index.html` doit ensuite appeler les fonctions pour les clics, les achats de boost et la progression du boost. Les écritures directes du client sur `score`, `boostExpiresAt` et `boostLastProcessedAt` doivent disparaître. Les règles de ce dépôt interdisent ces écritures directes.

Les règles incluses ici sont donc une cible de sécurité, pas encore des règles à publier avec l'ancien client. Les publier maintenant casserait le jeu.

## Déploiement

Prérequis : Firebase CLI, accès au projet `click-battle-80273`, Node.js 22 et facturation Firebase/Google Cloud configurée selon les exigences du projet.

Après migration et tests dans l'émulateur :

1. `firebase login`
2. `firebase use click-battle-80273`
3. `cd functions && npm install`
4. `firebase emulators:start --only functions,database`
5. Tester connexion, clics, classement, boost et récupération de compte.
6. Seulement après validation : `firebase deploy --only functions,database`

## Administration

Le tableau d'administration exige le custom claim `admin: true` attribué depuis un environnement de confiance avec Firebase Admin SDK. Ne place jamais de mot de passe ou de clé Admin dans `index.html`. Aucun compte administrateur n'est configuré par ces fichiers.
