import React, { useMemo, useState } from "react";
import ReactDOM from "react-dom/client";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { BookOpen, ExternalLink, Filter, Search, Star, Tag, X } from "lucide-react";
import "katex/dist/katex.min.css";
import "./styles.css";
import siteData from "./generated/site-data.json";

type TagGroup = "domain" | "method" | "task" | "status";

type Paper = {
  paperId: string;
  title: string;
  year: string;
  arxivId: string;
  links: Record<string, string>;
  summary: string;
  researchDirection: string;
  reportPath: string;
  markdown: string;
  tags: {
    domain: string[];
    method: string[];
    task: string[];
    status: string;
    confidence: number;
    rationale: string;
    needsReview: boolean;
  };
};

const data = siteData as {
  generatedAt: string;
  tagSchema: Record<TagGroup, string[]>;
  papers: Paper[];
};

const tagLabels: Record<TagGroup, string> = {
  domain: "领域",
  method: "方法",
  task: "任务",
  status: "状态",
};

function paperTags(paper: Paper, group: TagGroup) {
  return group === "status" ? [paper.tags.status] : paper.tags[group];
}

function matchesTag(paper: Paper, selected: Record<TagGroup, string>) {
  return (Object.entries(selected) as [TagGroup, string][]).every(([group, value]) => {
    if (!value) return true;
    return paperTags(paper, group).includes(value);
  });
}

function countByTag(papers: Paper[], group: TagGroup, tag: string) {
  return papers.filter((paper) => paperTags(paper, group).includes(tag)).length;
}

function App() {
  const [query, setQuery] = useState("");
  const [selectedTags, setSelectedTags] = useState<Record<TagGroup, string>>({
    domain: "",
    method: "",
    task: "",
    status: "",
  });
  const [selectedPaperId, setSelectedPaperId] = useState(data.papers[0]?.paperId ?? "");

  const filteredPapers = useMemo(() => {
    const lowered = query.trim().toLowerCase();
    return data.papers.filter((paper) => {
      const text = `${paper.title} ${paper.paperId} ${paper.summary} ${paper.researchDirection}`.toLowerCase();
      return (!lowered || text.includes(lowered)) && matchesTag(paper, selectedTags);
    });
  }, [query, selectedTags]);

  const selectedPaper = data.papers.find((paper) => paper.paperId === selectedPaperId) ?? filteredPapers[0] ?? data.papers[0];

  function updateTag(group: TagGroup, tag: string) {
    setSelectedTags((current) => ({
      ...current,
      [group]: current[group] === tag ? "" : tag,
    }));
  }

  function clearFilters() {
    setQuery("");
    setSelectedTags({ domain: "", method: "", task: "", status: "" });
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <BookOpen aria-hidden="true" />
          <div>
            <h1>论文报告库</h1>
            <p>{data.papers.length} 篇阅读报告</p>
          </div>
        </div>

        <label className="search-box">
          <Search aria-hidden="true" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索标题、摘要、方向"
          />
        </label>

        <div className="filter-title">
          <Filter aria-hidden="true" />
          <span>标签筛选</span>
          <button type="button" onClick={clearFilters} title="清除筛选">
            <X aria-hidden="true" />
          </button>
        </div>

        <div className="filter-groups">
          {(Object.keys(data.tagSchema) as TagGroup[]).map((group) => (
            <section className="filter-group" key={group}>
              <h2>{tagLabels[group]}</h2>
              <div className="tag-list">
                {data.tagSchema[group].map((tag) => (
                  <button
                    className={selectedTags[group] === tag ? "tag active" : "tag"}
                    key={tag}
                    type="button"
                    onClick={() => updateTag(group, tag)}
                  >
                    <span>{tag}</span>
                    <small>{countByTag(data.papers, group, tag)}</small>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      </aside>

      <main className="workspace">
        <section className="paper-list" aria-label="论文列表">
          <div className="section-header">
            <div>
              <span>筛选结果</span>
              <strong>{filteredPapers.length}</strong>
            </div>
          </div>

          <div className="cards">
            {filteredPapers.map((paper) => (
              <button
                className={paper.paperId === selectedPaper?.paperId ? "paper-card selected" : "paper-card"}
                key={paper.paperId}
                type="button"
                onClick={() => setSelectedPaperId(paper.paperId)}
              >
                <div className="card-topline">
                  <span>{paper.paperId}</span>
                  <span>{paper.year}</span>
                </div>
                <h2>{paper.title}</h2>
                <p>{paper.summary || paper.researchDirection}</p>
                <div className="card-tags">
                  {paper.tags.status === "重点" && (
                    <span className="status-tag">
                      <Star aria-hidden="true" />
                      重点
                    </span>
                  )}
                  {[...paper.tags.domain, ...paper.tags.method, ...paper.tags.task].slice(0, 5).map((tag) => (
                    <span key={tag}>{tag}</span>
                  ))}
                </div>
              </button>
            ))}
          </div>
        </section>

        {selectedPaper && (
          <article className="reader">
            <header className="reader-header">
              <div className="reader-meta">
                <span>{selectedPaper.paperId}</span>
                <span>{selectedPaper.year}</span>
                {selectedPaper.tags.needsReview && <span>需复查</span>}
              </div>
              <h2>{selectedPaper.title}</h2>
              <p>{selectedPaper.summary}</p>
              <div className="reader-tags">
                {[...selectedPaper.tags.domain, ...selectedPaper.tags.method, ...selectedPaper.tags.task, selectedPaper.tags.status].map((tag) => (
                  <span key={tag}>
                    <Tag aria-hidden="true" />
                    {tag}
                  </span>
                ))}
              </div>
              <div className="reader-links">
                {Object.entries(selectedPaper.links)
                  .filter(([, href]) => Boolean(href))
                  .map(([label, href]) => (
                    <a href={href} key={label} target="_blank" rel="noreferrer">
                      {label}
                      <ExternalLink aria-hidden="true" />
                    </a>
                  ))}
              </div>
            </header>

            <div className="markdown-body">
              <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]}>
                {selectedPaper.markdown}
              </ReactMarkdown>
            </div>
          </article>
        )}
      </main>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
