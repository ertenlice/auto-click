# CLICK BATTLE ⚡

Mini-jeu de clic multijoueur : chacun choisit un pseudo, clique sur le gros bouton et apparaît dans le classement partagé en direct.

## Mise en ligne

1. Dans GitHub, ouvre **Settings → Pages**.
2. Dans **Build and deployment**, choisis **Deploy from a branch**, branche `main`, dossier `/ (root)`, puis **Save**.
3. Le site sera publié à l'adresse : https://ertenlice.github.io/click-battle/

## Activer le mode multijoueur (Firebase gratuit)

Le site est statique sur GitHub Pages. Firebase Realtime Database assure la synchronisation en direct.

1. Crée un projet sur https://console.firebase.google.com/.
2. Ajoute une application Web (icône `</>`) et copie sa configuration.
3. Dans Authentication → Sign-in method, active **Anonymous**.
4. Dans Realtime Database, crée une base en région Europe.
5. Colle les valeurs de la configuration Web dans `index.html`, à la place des valeurs `REMPLACE_MOI`. Pour `databaseURL`, utilise exactement l'URL affichée dans Firebase.
6. Dans Realtime Database → Rules, publie ces règles de départ :

```json
{
  "rules": {
    "players": {
      ".read": true,
      "$uid": {
        ".write": "auth != null && auth.uid == $uid",
        ".validate": "newData.hasChildren(['name', 'score', 'online'])",
        "name": { ".validate": "newData.isString() && newData.val().length >= 2 && newData.val().length <= 18" },
        "score": { ".validate": "newData.isNumber() && newData.val() >= 0" },
        "online": { ".validate": "newData.isBoolean()" },
        "lastSeen": { ".validate": "newData.isNumber()" },
        "$other": { ".validate": false }
      }
    }
  }
}
```

7. Enregistre `index.html` sur GitHub. GitHub Pages republiera le site automatiquement.

## À savoir

- Sans Firebase configuré, la page s'affiche mais le classement partagé ne peut pas fonctionner.
- Les règles ci-dessus autorisent la lecture publique du classement et chaque compte anonyme ne peut écrire que sa propre fiche. Pour un jeu public exposé aux tricheurs, ajoute ensuite une validation côté serveur (Cloud Functions/App Check) : un compteur côté navigateur ne peut pas garantir un score anti-triche.
- Les clics sont envoyés par paquets de cinq pour limiter le nombre d'écritures réseau.
