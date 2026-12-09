MD_PATHS := README.md AGENTS.md docs skills
MDFORMAT := uvx --from mdformat==1.0.0 --with mdformat-gfm==1.0.0 --with mdformat-frontmatter==2.2.0 --with mdformat-sembr==0.2.0 mdformat
SKILLS_VALIDATE := uvx --from skills-ref==0.1.1 agentskills validate

.PHONY: all check check-format check-links check-design check-skills check-copies check-cli check-cli-docs format docs-install docs-build docs-dev help

.DEFAULT_GOAL := help

all: check help ## Run all checks, then show available commands

check: check-format check-links check-design check-skills check-copies check-cli check-cli-docs ## Run all checks

check-format: ## Check Markdown formatting
	$(MDFORMAT) --check --wrap keep $(MD_PATHS)

check-links: ## Check local links and anchors
	uvx --from mdlinkcheck==0.2.0 mdlinkcheck $(MD_PATHS)

check-design: ## Check the design indexes and overview coverage
	@set -e; for file in docs/design/index.md docs/design/overviews/index.md; do \
		[ -f "$$file" ] || { echo "Missing design index: $$file"; exit 1; }; \
	done
	@set -e; find docs/design/overviews -type f -name '*.md' | while IFS= read -r doc; do \
		name=$${doc#docs/design/overviews/}; [ "$$name" = "index.md" ] && continue; \
		grep -Fq "($$name)" docs/design/overviews/index.md || { \
			echo "Overview is missing from docs/design/overviews/index.md: $$name"; exit 1; \
		}; \
	done

check-skills: ## Validate every skill in skills/
	@set -e; for skill in skills/*/; do \
		[ -d "$$skill" ] || continue; \
		$(SKILLS_VALIDATE) "$$skill"; \
	done

check-copies: ## Check that copied skill references are identical
	@cd skills && \
	plan=$$(cd seams-plan/references && ls shaping-*.md) && \
	route=$$(cd seams-route/references && ls shaping-*.md) && \
	[ "$$plan" = "$$route" ] && \
	ok=true && for f in $$plan; do diff seams-plan/references/$$f seams-route/references/$$f || ok=false; done && $$ok || { \
		echo "The shaping-*.md references in seams-plan and seams-route differ; change both together."; exit 1; \
	}

check-cli: ## Build the CLI package and run its tests
	npm ci && npm run build && npm test

check-cli-docs: ## Check that the generated CLI docs match the CLI
	node cli/scripts/generate-docs.ts --check

format: ## Format Markdown files
	$(MDFORMAT) --wrap keep $(MD_PATHS)

DOCCMD := npx --no-install docmd

docs-install: ## Install the docmd site dependencies
	npm install --no-audit --no-fund --loglevel=error

docs-build: docs-install ## Build the docs site with docmd
	rm -rf site
	npm run docs:cli
	$(DOCCMD) build

docs-dev: docs-install ## Start the docmd dev server
	$(DOCCMD) dev

help: ## Show available commands
	@grep -E '^[a-zA-Z_-]+:.*## ' $(MAKEFILE_LIST) | sort | awk 'BEGIN {FS = ":.*## "}; {printf "  %-16s %s\n", $$1, $$2}'
