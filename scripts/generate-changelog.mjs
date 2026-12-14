#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const STABLE_TAG = /^v?(\d+)\.(\d+)\.(\d+)$/;
const root = process.cwd();
const check = process.argv.includes("--check");
const historyOnly = process.argv.includes("--history-only");
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

function git(...args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

function compareVersions(left, right) {
  return Number(right.major) - Number(left.major)
    || Number(right.minor) - Number(left.minor)
    || Number(right.patch) - Number(left.patch);
}

function parseVersion(value) {
  const match = STABLE_TAG.exec(value);
  return match ? { version: `${match[1]}.${match[2]}.${match[3]}`, major: match[1], minor: match[2], patch: match[3] } : undefined;
}

function repositoryUrl() {
  if (typeof pkg.repository === "string") return pkg.repository;
  if (typeof pkg.repository?.url === "string") return pkg.repository.url;
  return git("config", "--get", "remote.origin.url");
}

function githubRepository(url) {
  const match = url.match(/github\.com[/:]([^/]+\/[^/]+?)(?:\.git)?$/);
  if (!match) throw new Error(`Cannot determine GitHub repository from ${url}`);
  return match[1];
}

function mergedPullRequests(repository) {
  const output = execFileSync("gh", [
    "api", "--paginate", "--jq",
    '.[] | select(.merged_at != null) | {number,title,html_url,merged_at,merge_commit_sha} | @json',
    `/repos/${repository}/pulls?state=closed&base=main&per_page=100`,
  ], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 16 * 1024 * 1024 });
  return output.split("\n").filter(Boolean).map((line) => JSON.parse(line));
}

function commitsInRange(start, end) {
  const output = start ? git("rev-list", `${start}..${end}`) : git("rev-list", end);
  return new Set(output.split("\n").filter(Boolean));
}

function cleanTitle(title) {
  return title.replace(/[\r\n]+/g, " ").trim();
}

function compareLink(repository, from, to) {
  if (from) return `https://github.com/${repository}/compare/${from}...${to}`;
  return `https://github.com/${repository}/commits/${to}`;
}

const repository = githubRepository(repositoryUrl());
const tags = git("tag", "--list", "v*")
  .split("\n")
  .map(parseVersion)
  .filter(Boolean)
  .sort(compareVersions)
  .map(({ version }) => ({ version, tag: `v${version}` }));
const uniqueTags = tags.filter((tag, index) => tags.findIndex((other) => other.version === tag.version) === index);
const pullRequests = mergedPullRequests(repository);
const current = parseVersion(pkg.version);
const releases = [...uniqueTags];
if (!historyOnly && current && !uniqueTags.some((release) => release.version === current.version)) {
  releases.unshift({ version: current.version, tag: "HEAD" });
}

const sections = releases.map((release, index) => {
  const previous = releases[index + 1]?.tag;
  const commits = commitsInRange(previous, release.tag);
  const matching = pullRequests
    .filter((pr) => pr.merge_commit_sha && commits.has(pr.merge_commit_sha))
    .filter((pr, prIndex, all) => all.findIndex((candidate) => candidate.number === pr.number) === prIndex)
    .sort((left, right) => left.merged_at.localeCompare(right.merged_at) || left.number - right.number);
  const lines = [`## [${release.version}]`];
  if (matching.length) {
    lines.push("", ...matching.map((pr) => `- [#${pr.number}](${pr.html_url}) ${cleanTitle(pr.title)}`));
  } else {
    const label = previous ? `${previous}...${release.tag}` : release.tag;
    lines.push("", `- [Compare ${label}](${compareLink(repository, previous, release.tag)})`);
  }
  return lines.join("\n");
});

const expected = `${sections.join("\n\n")}\n`;
const path = new URL("../CHANGELOG.txt", import.meta.url);
if (check) {
  let actual = "";
  try { actual = readFileSync(path, "utf8"); } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  if (actual !== expected) {
    console.error("CHANGELOG.txt is out of date; run the changelog generator.");
    process.exitCode = 1;
  }
} else {
  writeFileSync(path, expected);
}
