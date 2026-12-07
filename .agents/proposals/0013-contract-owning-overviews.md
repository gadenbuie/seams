---
title: Contract-owning design overviews
description: Read when deciding how design overviews state current contracts without gaining canon authority.
status: accepted
created: 2026-12-07
source: Operator discussion about normative subsystem contracts in design overviews
---

# Proposal: Contract-owning design overviews

Accepted on 2026-12-07.

- **Related:** [Documentation as part of project memory](0002-documentation-as-memory.md), [invariant 1](../../docs/design/invariants.md#1-each-statement-lives-in-the-home-that-matches-its-type), [invariant 3](../../docs/design/invariants.md#3-memory-gains-authority-only-through-operator-acceptance), and [normative and informative text](../../docs/supporting-ideas.md#1-sorting-statements-by-type)

## Summary

A design overview may own the detailed current contract for a system or subsystem, including prescriptive statements about behavior that compatible implementations and changes are expected to preserve. This normative wording does not make the overview canon or give it independent authority to authorize or prohibit work.

The proposal gives operators, maintainers, and agents a consistent way to write, review, and reconcile detailed contracts without turning every evolving contract detail into a canon amendment.

## Motivation

Projects often need precise contract prose for protocol lifecycles, persistence formats, public API behavior, concurrency ownership, error semantics, and similar obligations. Code and tests can show what currently happens, but they do not always make the intended obligations across components cheap to understand. A maintainer needs a place to state those obligations, and a reviewer needs to know whether an implementation may change them.

The current seams guidance pulls these contracts toward different homes:

- The accepted documentation proposal says to fold lasting contracts into the owning overview.
- The overview index says to keep interface contracts in code.
- The documentation procedure says both to keep interface details in code and to fold lasting contracts into the owning document.
- Reconciliation treats documents that read like rules, including a specification written in the present tense, as possible memory acting like canon.

An agent can therefore make either of two mistakes. It can treat normative wording as independent canon authority and require operator acceptance for every routine contract evolution, or it can treat the contract as merely descriptive and miss an obligation that the selected work had to preserve. Operators then review either unnecessary canon churn or unintended contract changes.

The underlying distinction is not whether a statement uses words such as "must" or "never". The distinction is which artifact owns the current contract statement, which artifact authorizes a change, and which evidence establishes current behavior.

## Agreed

### Contract-owning overviews

- A design overview may own the detailed current contract for a system or subsystem when the obligations need a connected explanation that code, tests, and user documentation cannot provide cheaply.
- A contract-owning overview is a normal design overview. It uses the existing overview home, frontmatter, discovery, maintenance, and review procedures.
- The overview may use normative language, e.g., "must" and "never", to state behavior that compatible implementations and changes are expected to preserve.
- Normative language describes the current contract. It does not make the overview canon or give it independent authority to authorize or prohibit work.
- A substantial contract can occupy its own descriptively named overview when the creation test for an overview is met. A contract does not need a separate document for every interface, feature, or work item.

### Authority and change

- Canon, accepted proposals, and direct operator requests determine whether a contract change is authorized. Work items carry that authorized scope.
- Code, tests, and runtime evidence establish what the implementation currently does.
- A work item's scope can require preservation of the current contract without elevating every contract detail to canon.
- An intentional contract change updates the owning overview, implementation, and tests in the same body of work. Canon changes only when the accepted rules governing that contract also change.
- A reviewer can reject an unrequested contract change because it exceeds the selected scope or violates a governing invariant, not because the overview independently acquired canon authority.
- An overview links to canon or an accepted proposal when it explains an accepted rule or decision. It does not claim that its own persistence, detail, or normative wording gives that rule authority.

### Choosing the owning home

- A statement's home tells an agent how much authority it has. A rule the operator has accepted into canon binds work, and changing it requires explicit operator acceptance. An agent never guesses whether the operator would accept or reject a change, and it asks the operator when a statement's home is unclear.
- The operator or `seams-adopt` decides what goes into canon, by asking the operator which rules bind regardless of a change's other benefits. Agents working from a document don't make that judgment.
- Keep a current contract detail in an overview when it may evolve through ordinarily authorized work, provided the implementation, tests, and overview change together.
- Keep exhaustive field schemas, function signatures, and similar details in code or generated reference when those sources express them most precisely.
- Keep cross-component obligations, lifecycle rules, ordering guarantees, failure behavior, and compatibility expectations in the owning overview when they need connected prose.
- Put a standing preference about how to write or present a contract in principles rather than turning it into an invariant.

### Adoption and reconciliation

- Adoption sorts statements by their authority and purpose, not by the presence of normative keywords.
- Reconciliation checks whether memory claims independent authority, overrides canon, or authorizes work by itself. Normative wording alone is not drift.
- Reconciliation continues to check whether a contract overview agrees with canon and reality, and whether intentional contract changes updated the owning overview with the work.

## Set aside

- **Add a separate contract statement type, `contracts/` home, or manifest key.** The existing design overview type already supplies the needed discovery, maintenance, and authority boundary. A new type would add structure without answering a new authority question.
- **Add a `contract_` filename prefix.** Descriptive subsystem filenames are enough. A new prefix needs evidence of a discovery problem that the index and existing conventions cannot solve.
- **Move every detailed contract rule into `invariants/`.** Topic-scoped invariants are appropriate for non-negotiable rules, but making every evolving contract detail canon would require operator acceptance for routine implementation work and fill canon with implementation detail.
- **Treat normative overviews as independently binding.** This would let memory prohibit work without operator acceptance and would recreate the authority drift that invariant 3 prevents.
- **Require a contract overview for every interface.** Code or generated reference is enough when it already gives the reader a precise and understandable contract.
- **Change the authority of user documentation.** This proposal clarifies design overviews and leaves the existing user-documentation type unchanged.

## Open questions

None.

## Changes on acceptance

The canon changes below take effect at acceptance because they clarify the authority that guides documentation, planning, implementation, review, adoption, and reconciliation. No invariant enters as **Planned**.

### Canon

#### `docs/design/invariants.md`

Replace the design overview entry in invariant 1 with:

> - Design overview
>   - **Location:** `docs/design/overviews/`
>   - **Weight and context:** Descriptive weight for the current design, including the detailed current contract for a system or subsystem.
>     It may use normative language, e.g., "must" and "never", to state behavior that compatible implementations and changes are expected to preserve.
>     This language does not make the overview canon or give it independent authority to authorize or prohibit work.
>     Canon, accepted proposals, and direct operator requests determine whether a contract change is authorized; work items carry that authorized scope.
>     Code, tests, and runtime evidence establish current behavior.
>     The overview helps maintainers and reviewers understand the system, but doesn't override reality or canon.

Replace the final sentence of invariant 3 with:

> A design overview can explain an accepted rule or decision, or own the current detailed statement of a subsystem contract, without claiming independent authority.
> When it explains an accepted rule or decision, the overview links to its canon or proposal.
> Normative wording does not change the overview's authority as memory.

### Work selected

Acceptance selects these outcomes:

- Explain contract-owning overviews in the guide and the design overview index, including the difference between a contract's current statement, permission to change it, and evidence of current behavior.
- Revise the shared documentation procedure so it distinguishes exhaustive interface details best owned by code or generated reference from cross-component contract obligations best explained in an overview.
- Update adoption so existing specifications and normative prose are sorted by authority and purpose rather than by keywords or file-wide classification, and so the operator, not the agent, decides which statements become canon.
- Update reconciliation so it checks claims of independent authority and contract drift instead of treating normative language or present-tense specifications as drift by themselves.
- Update the supporting ideas document so its explanation of normative and informative text no longer implies that normative wording must live only in canon.
- Add generic examples that show a rule belonging in canon, a current contract detail belonging in an overview, and exhaustive interface detail belonging in code or generated reference.
- Verify the documentation with `make check` and walk the reading paths for authoring a contract-owning overview, changing that contract through accepted work, and reconciling both legitimate contract prose and actual authority drift.

Acceptance does not select a new document type, manifest field, filename prefix, required template, CLI feature, or migration of existing project documentation. It does not require every project to create contract overviews, and it does not change the authority of user documentation.

Documentation affected: [the guide](../../docs/guide.md), [the design overview index](../../docs/design/overviews/index.md), [supporting ideas](../../docs/supporting-ideas.md), [the shared documentation procedure](../../skills/seams-document/references/documentation.md), [seams-adopt](../../skills/seams-adopt/SKILL.md), and [seams-reconcile](../../skills/seams-reconcile/SKILL.md). No new design overview is expected.
