# Review threads

The re-check reads the pull request's threads and resolves its own. `dw-sdlc` has no command for either,
so the skill runs `gh api graphql`. `<owner>`, `<repo>` and `<n>` come from the pull request.

Read the threads:

```bash
gh api graphql -f owner=<owner> -f repo=<repo> -F n=<n> -f query='
query($owner: String!, $repo: String!, $n: Int!) {
  repository(owner: $owner, name: $repo) {
    pullRequest(number: $n) {
      reviewThreads(first: 100) {
        nodes { id isResolved isOutdated path line originalLine
          comments(first: 1) { nodes { body author { login } } } }
      }
    }
  }
}'
```

A thread is this skill's own when its first comment's author is the viewer (`gh api user -q .login`) and
its `path` is the row's file. Match it to a row by what its body asks to change, not by line, since a
fix above it moves the line; an outdated thread has `line` null, so read `originalLine`. A row whose
earlier thread is `isResolved` gets no new one: the dev answered it.

Resolve one, the thread of a `fix` row the re-check confirms fixed:

```bash
gh api graphql -f id=<thread id> -f query='mutation($id: ID!) { resolveReviewThread(input: {threadId: $id}) { thread { isResolved } } }'
```
