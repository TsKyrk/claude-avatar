# claude-avatar

Un mage en pixel art qui tient compagnie à Claude Code : il parle pendant que
Claude répond, comme les portraits animés des vieux jeux vidéo.

*A pixel-art wizard for Claude Code that talks while Claude replies, like the
animated portraits of old video games. The interface is in French.*

| Il vous écoute | Il réfléchit | Il parle |
| :---: | :---: | :---: |
| <img src="docs/ecoute.svg" width="180" alt="Le mage écoute"> | <img src="docs/reflechit.svg" width="180" alt="Le mage réfléchit"> | <img src="docs/parle.svg" width="180" alt="Le mage parle"> |

- **Claude répond** : la bouche s'anime, au moins 5 secondes par prise de parole.
- **Claude réfléchit ou utilise un outil** : le mage lève les yeux, trois points
  défilent.
- **Le reste du temps** : il cligne des yeux.

Le mod fonctionne en local : il n'appelle aucun service et n'enregistre rien
hors de la session. Il n'a pas de voix.

## Installation

Il faut une version récente de Claude Code. Le mod est développé avec la
2.1.358 ; la 2.1.299 est trop ancienne.

Dans une session Claude Code en terminal :

```
/plugin install mage --marketplace TsKyrk/claude-avatar
```

Depuis un shell :

```
claude plugin install mage --marketplace TsKyrk/claude-avatar
```

Dans l'application de bureau : **+** à côté de la zone de saisie, puis
**Plugins**, **Add marketplace** avec `TsKyrk/claude-avatar`, puis **Add plugin**.

Ouvrez ensuite une nouvelle session. Dans VS Code, rechargez d'abord la fenêtre
(**Developer: Reload Window**).

### Depuis la 0.1

Le mod s'appelait `portrait-retro` avant la 0.2.0. Retirez l'ancien, puis installez
`mage` comme ci-dessus :

```
claude plugin uninstall portrait-retro@claude-avatar
claude plugin marketplace update claude-avatar
```

### L'avertissement à l'installation

Claude Code peut afficher ce message :

> A hook may approve or rewrite every tool call before you're asked.
> Couldn't check what this hook does

Il ne vient pas du mage en particulier : avec Claude Code 2.1.358, un mod vide
le déclenche aussi, car Claude Code n'a pas pu analyser son code. Le mage
n'approuve et ne modifie aucun appel d'outil. Depuis la 0.1.1, il ne les écoute
même plus ; contrairement à ce qu'annonce le commit de cette version,
l'avertissement s'affiche toujours. Le code à relire est dans
[`hooks/register.tsx`](hooks/register.tsx).

## Où apparaît le mage

| | Emplacement | Bouche | `/portrait` |
| --- | --- | --- | --- |
| Application de bureau | panneau « Mage » | suit les lettres du texte | rouvre le panneau |
| Terminal | panneau « Mage » | suit les lettres du texte | rouvre le panneau |
| Extension VS Code | au-dessus de la saisie, à gauche | animation en boucle | masque ou réaffiche le mage |

L'affichage dans le terminal n'est couvert que par les tests automatiques. Le mod
ne fonctionne pas dans les conversations classiques de claude.ai.

## Développement

```
claude --plugin-dir .
claude plugin validate .
claude plugin test .
```

- `hooks/sprite.ts` : le dessin, les expressions et l'image animée.
- `hooks/mage.tsx` : l'animation pour l'application et le terminal.
- `hooks/register.tsx` : le lien avec Claude Code (humeurs, durées, emplacements).

## Licence

[MIT](LICENSE)
