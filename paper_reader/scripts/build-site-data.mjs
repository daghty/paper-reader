import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const publicPapersDir = path.join(root, "public", "papers");
const generatedDir = path.join(root, "src", "generated");
const tagsPath = path.join(root, "tags", "paper-tags.json");

const allowed = {
  domain: ["自动驾驶", "机器人", "3D视觉", "视觉基础模型", "大模型训练"],
  method: ["VLA", "世界模型", "强化学习", "扩散模型", "3DGS", "测试时训练", "蒸馏", "量化", "开放词汇检测", "视觉里程计"],
  task: ["轨迹规划", "场景重建", "目标检测", "异常检测", "多任务泛化", "高效推理"],
  status: ["待读", "已读", "重点", "复查"],
};

function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, "utf8"));
}

function listPaperDirs() {
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\d{4}\.\d+/.test(entry.name))
    .map((entry) => entry.name)
    .sort();
}

function findReportFile(dir) {
  const files = readdirSync(path.join(root, dir));
  const report = files.find((file) => file.endsWith("_阅读报告.md"));
  if (!report) {
    return "";
  }
  return path.join(root, dir, report);
}

function extractLine(markdown, label) {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`^-\\s*(?:\\*\\*)?${escaped}(?:\\*\\*)?\\s*[:：]\\s*(.+)$`, "m");
  const match = markdown.match(pattern);
  return match ? match[1].trim() : "";
}

function extractYear(markdown, metadata) {
  const rawYear = extractLine(markdown, "年份");
  const match = rawYear.match(/\d{4}/) || metadata.version?.match(/\d{4}/) || metadata.arxiv_id?.match(/^(\d{2})/);
  if (!match) return "";
  if (match[0].length === 2) return `20${match[0]}`;
  return match[0];
}

function ensureKnownTags(paperId, tags) {
  for (const field of ["domain", "method", "task"]) {
    for (const tag of tags[field] || []) {
      if (!allowed[field].includes(tag)) {
        throw new Error(`${paperId}: unknown ${field} tag "${tag}"`);
      }
    }
  }
  if (!allowed.status.includes(tags.status)) {
    throw new Error(`${paperId}: unknown status "${tags.status}"`);
  }
}

function safeAssetPath(value) {
  return value.replace(/\\/g, "/").replace(/^\.?\//, "");
}

function copyOrConvertImage(paperDir, imageTarget) {
  const cleanTarget = decodeURIComponent(imageTarget.split("#")[0].split("?")[0]);
  if (/^(https?:)?\/\//.test(cleanTarget) || cleanTarget.startsWith("data:")) {
    return imageTarget;
  }

  const source = path.join(root, paperDir, cleanTarget);
  if (!existsSync(source)) {
    console.warn(`Missing image asset: ${paperDir}/${cleanTarget}`);
    return "";
  }

  const parsed = path.parse(cleanTarget);
  const relativeDir = path.dirname(cleanTarget) === "." ? "" : path.dirname(cleanTarget);
  const destDir = path.join(publicPapersDir, paperDir, relativeDir);
  mkdirSync(destDir, { recursive: true });

  if (parsed.ext.toLowerCase() === ".pdf") {
    const pngName = `${parsed.name}.png`;
    const outputBase = path.join(destDir, parsed.name);
    const outputFile = path.join(destDir, pngName);
    const result = spawnSync("pdftoppm", ["-png", "-singlefile", "-r", "180", source, outputBase], {
      encoding: "utf8",
    });
    if (result.status !== 0 || !existsSync(outputFile)) {
      throw new Error(`${paperDir}: failed to convert ${cleanTarget}\n${result.stderr || result.stdout}`);
    }
    return safeAssetPath(path.posix.join("papers", paperDir, relativeDir, pngName));
  }

  const dest = path.join(destDir, parsed.base);
  copyFileSync(source, dest);
  return safeAssetPath(path.posix.join("papers", paperDir, relativeDir, parsed.base));
}

function rewriteMarkdownAssets(markdown, paperDir) {
  return markdown.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (full, alt, target) => {
    const rewritten = copyOrConvertImage(paperDir, target.trim());
    if (!rewritten) {
      return `> 图片缺失：\`${target.trim()}\``;
    }
    return `![${alt}](${rewritten})`;
  });
}

function main() {
  const tagData = existsSync(tagsPath) ? readJson(tagsPath) : {};
  const paperDirs = listPaperDirs();

  rmSync(publicPapersDir, { recursive: true, force: true });
  mkdirSync(publicPapersDir, { recursive: true });
  mkdirSync(generatedDir, { recursive: true });

  const papers = paperDirs.flatMap((paperDir) => {
    const metadataPath = path.join(root, paperDir, "metadata.json");
    if (!existsSync(metadataPath)) {
      throw new Error(`Missing metadata.json in ${paperDir}`);
    }

    const metadata = readJson(metadataPath);
    const reportPath = findReportFile(paperDir);
    if (!reportPath) {
      console.warn(`Skipping ${paperDir}: missing *_阅读报告.md`);
      return [];
    }
    const rawMarkdown = readFileSync(reportPath, "utf8");
    const paperId = metadata.arxiv_id || paperDir.split("_")[0];
    const tags = {
      domain: [],
      method: [],
      task: [],
      status: "已读",
      confidence: 0,
      rationale: "未提供标签依据。",
      needsReview: true,
      ...(tagData[paperId] || {}),
    };

    ensureKnownTags(paperId, tags);

    return [{
      paperId,
      title: metadata.title || extractLine(rawMarkdown, "论文标题") || paperDir,
      year: extractYear(rawMarkdown, metadata),
      arxivId: metadata.paper_id_with_version || metadata.arxiv_id || paperId,
      links: {
        arxiv: metadata.arxiv_abs_url || "",
        pdf: metadata.arxiv_pdf_url || "",
        code: extractLine(rawMarkdown, "Code 链接") || extractLine(rawMarkdown, "项目页面") || "",
        hjfy: metadata.hjfy_url || "",
        papersCool: metadata.papers_cool_url || "",
      },
      summary: extractLine(rawMarkdown, "本文一句话概括"),
      researchDirection: extractLine(rawMarkdown, "论文研究方向"),
      reportPath: path.relative(root, reportPath),
      assetBase: safeAssetPath(path.posix.join("papers", paperDir)),
      markdown: rewriteMarkdownAssets(rawMarkdown, paperDir),
      tags,
    }];
  });

  papers.sort((a, b) => {
    const yearDiff = String(b.year).localeCompare(String(a.year));
    return yearDiff || a.title.localeCompare(b.title);
  });

  const output = {
    generatedAt: new Date().toISOString(),
    tagSchema: allowed,
    papers,
  };

  writeFileSync(path.join(generatedDir, "site-data.json"), `${JSON.stringify(output, null, 2)}\n`);
  console.log(`Generated ${papers.length} papers.`);
}

main();
