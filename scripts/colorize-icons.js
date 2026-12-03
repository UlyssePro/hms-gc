// Génère une couleur perceptuellement distincte et stable (OKLCH) pour chaque icône Lucide.
// Usage : node scripts/colorize-icons.js [src ou fichiers...] [--list] [--check]

import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as lucide from "lucide-react";

const ROOT = process.cwd();
const DEFAULT_TARGET = "src";
const STYLESHEET_FILE = path.join(ROOT, "src", "app", "globals.css");
const START_MARKER = "/* BEGIN GENERATED LUCIDE COLORS */";
const END_MARKER = "/* END GENERATED LUCIDE COLORS */";
const SOURCE_EXTENSIONS = /\.(tsx?|jsx?)$/i;
const IGNORED_DIRS = new Set([
  ".next",
  "node_modules",
  ".git",
  "dist",
  "build",
]);

function walk(directory, files) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!IGNORED_DIRS.has(entry.name)) {
        walk(path.join(directory, entry.name), files);
      }
    } else if (SOURCE_EXTENSIONS.test(entry.name)) {
      files.push(path.join(directory, entry.name));
    }
  }
}

function collectFiles(targets) {
  const files = [];
  for (const target of targets) {
    const fullPath = path.resolve(ROOT, target);
    if (!fs.existsSync(fullPath)) {
      throw new Error(`Chemin introuvable : ${target}`);
    }
    if (fs.statSync(fullPath).isDirectory()) {
      walk(fullPath, files);
    } else if (SOURCE_EXTENSIONS.test(fullPath)) {
      files.push(fullPath);
    }
  }
  return files;
}

function scriptKind(filePath) {
  switch (path.extname(filePath).toLowerCase()) {
    case ".tsx":
      return ts.ScriptKind.TSX;
    case ".jsx":
      return ts.ScriptKind.JSX;
    case ".js":
      return ts.ScriptKind.JS;
    default:
      return ts.ScriptKind.TS;
  }
}

function collectIconNames(files) {
  const icons = new Set();

  for (const filePath of files) {
    const sourceFile = ts.createSourceFile(
      filePath,
      fs.readFileSync(filePath, "utf8"),
      ts.ScriptTarget.Latest,
      true,
      scriptKind(filePath),
    );
    const localIcons = new Map();
    const namespaces = new Set();

    for (const statement of sourceFile.statements) {
      if (
        !ts.isImportDeclaration(statement) ||
        !ts.isStringLiteral(statement.moduleSpecifier) ||
        statement.moduleSpecifier.text !== "lucide-react" ||
        !statement.importClause ||
        statement.importClause.isTypeOnly
      ) {
        continue;
      }

      const bindings = statement.importClause.namedBindings;
      if (bindings && ts.isNamedImports(bindings)) {
        for (const specifier of bindings.elements) {
          if (specifier.isTypeOnly) continue;
          localIcons.set(
            specifier.name.text,
            specifier.propertyName?.text ?? specifier.name.text,
          );
        }
      } else if (bindings && ts.isNamespaceImport(bindings)) {
        namespaces.add(bindings.name.text);
      }
    }

    function visit(node) {
      if (
        ts.isIdentifier(node) &&
        localIcons.has(node.text) &&
        !ts.isImportSpecifier(node.parent)
      ) {
        icons.add(localIcons.get(node.text));
      }

      if (
        ts.isPropertyAccessExpression(node) &&
        ts.isIdentifier(node.expression) &&
        namespaces.has(node.expression.text)
      ) {
        icons.add(node.name.text);
      }

      if (
        ts.isElementAccessExpression(node) &&
        ts.isIdentifier(node.expression) &&
        namespaces.has(node.expression.text) &&
        node.argumentExpression &&
        ts.isStringLiteral(node.argumentExpression)
      ) {
        icons.add(node.argumentExpression.text);
      }

      ts.forEachChild(node, visit);
    }

    visit(sourceFile);
  }

  return [...icons].sort((a, b) => a.localeCompare(b));
}

function iconEntries(iconNames) {
  const entries = new Map();
  for (const name of iconNames) {
    const Icon = lucide[name];
    if (!Icon || (typeof Icon !== "function" && typeof Icon !== "object")) {
      throw new Error(`L’icône Lucide "${name}" est introuvable ou invalide.`);
    }

    const markup = renderToStaticMarkup(createElement(Icon));
    const classes = markup.match(/class="([^"]+)"/)?.[1].split(/\s+/) ?? [];
    const className = classes.find(
      (value) => value.startsWith("lucide-") && value !== "lucide",
    );
    if (!className) {
      throw new Error(`Impossible de déterminer la classe Lucide de ${name}.`);
    }

    const entry = entries.get(className) ?? { className, names: [] };
    entry.names.push(name);
    entries.set(className, entry);
  }
  return [...entries.values()].sort((a, b) =>
    a.className.localeCompare(b.className),
  );
}

// Hash FNV-1a 32-bit pour mélanger l'ordre alphabétique des icônes
// (évite que ArrowUp, ArrowDown, ArrowLeft se suivent avec des teintes proches)
function fnv1aHash(str) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Génère une palette OKLCH perceptuellement maximale :
 * - Répartit les teintes uniformément sur 360°
 * - Utilise une séquence de Halton/permutation pour espacer au maximum les teintes voisines
 * - Varie la luminosité (L) et la chroma (C) sur plusieurs niveaux pour démultiplier les nuances visibles
 */
function assignDistinctColors(entries) {
  const count = entries.length;

  // Trie les entrées par hash pour casser les groupes sémantiques (ex: tous les "Arrow*", "File*", "User*")
  const shuffled = [...entries].sort(
    (a, b) => fnv1aHash(a.className) - fnv1aHash(b.className),
  );

  // Niveaux de luminosité et saturation (Chroma) équilibrés pour fond clair ET fond sombre
  const lightnessTiers = [0.62, 0.72, 0.54, 0.78];
  const chromaTiers = [0.22, 0.17, 0.25];

  const colorMap = new Map();

  shuffled.forEach((entry, i) => {
    // Distribution équidistante sur le cercle chromatique + décalage par paliers
    const hueStep = 360 / count;
    const hue = (i * hueStep + (i % 4) * 11) % 360;

    // On alterne L et C de façon décalée (nombres premiers entre eux : 4 et 3)
    // pour éviter toute répétition de combinaison
    const lightness = lightnessTiers[i % lightnessTiers.length];
    const chroma = chromaTiers[i % chromaTiers.length];

    const color = `oklch(${lightness.toFixed(2)} ${chroma.toFixed(2)} ${hue.toFixed(1)}deg)`;
    colorMap.set(entry.className, color);
  });

  return colorMap;
}

function createStylesheet(entries) {
  const colorMap = assignDistinctColors(entries);

  const rules = entries.map((entry) => {
    const color = colorMap.get(entry.className);
    // Double sélecteur pour garantir la priorité sur les classes utilitaires parentes
    // sans bloquer un override explicite via style={{ color: ... }}
    return `svg.lucide.${entry.className} { color: ${color}; } /* ${entry.names.join(", ")} */`;
  });

  return [
    START_MARKER,
    "/* Généré par scripts/colorize-icons.js — ne pas modifier manuellement. */",
    ...rules,
    END_MARKER,
    "",
  ].join("\n");
}

function updateStylesheet(current, generated) {
  const start = current.indexOf(START_MARKER);
  const end = current.indexOf(END_MARKER);

  if (start >= 0 || end >= 0) {
    if (start < 0 || end < start) {
      throw new Error("Les marqueurs des couleurs d’icônes sont incomplets.");
    }
    return `${current.slice(0, start)}${generated}${current
      .slice(end + END_MARKER.length)
      .replace(/^\r?\n/, "")}`;
  }

  const importStatement = '@import "tailwindcss";';
  const importIndex = current.indexOf(importStatement);
  if (importIndex === -1) {
    throw new Error(`Import Tailwind introuvable dans ${STYLESHEET_FILE}.`);
  }
  const importEnd = importIndex + importStatement.length;
  return `${current.slice(0, importEnd)}\n\n${generated}${current
    .slice(importEnd)
    .replace(/^\s*/, "")}`;
}

function main() {
  const args = process.argv.slice(2);
  const list = args.includes("--list");
  const check = args.includes("--check");
  const targets = args.filter((arg) => arg !== "--list" && arg !== "--check");
  const files = collectFiles(targets.length > 0 ? targets : [DEFAULT_TARGET]);
  const iconNames = collectIconNames(files);

  if (iconNames.length === 0) {
    throw new Error("Aucune icône Lucide utilisée n’a été trouvée.");
  }

  const entries = iconEntries(iconNames);
  const colorMap = assignDistinctColors(entries);
  const stylesheet = createStylesheet(entries);
  const current = fs.readFileSync(STYLESHEET_FILE, "utf8");
  const updated = updateStylesheet(current, stylesheet);

  if (list) {
    entries.forEach((entry) => {
      console.log(
        `${entry.names.join(", ").padEnd(30)} ${colorMap.get(entry.className)}`,
      );
    });
  }

  if (check) {
    if (current !== updated) {
      console.error("Les couleurs générées sont absentes ou obsolètes.");
      process.exitCode = 1;
      return;
    }
    console.log(`${entries.length} icônes visuelles vérifiées.`);
    return;
  }

  if (current !== updated) {
    fs.writeFileSync(STYLESHEET_FILE, updated, "utf8");
    console.log(`Styles générés dans ${path.relative(ROOT, STYLESHEET_FILE)}.`);
  } else {
    console.log("Les couleurs sont déjà à jour.");
  }
  console.log(
    `${iconNames.length} références Lucide recensées, ${entries.length} icônes visuelles colorées.`,
  );
}

main();
