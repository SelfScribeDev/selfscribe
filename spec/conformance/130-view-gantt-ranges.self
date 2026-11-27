~~~ selfscribe
use data
~~~
```data plan as gantt by start to end group team
task, team:choice(design|build), start:date, end:date
Research, design, 2026-03-02, 2026-03-13
Mock-ups, design, 2026-03-09, 2026-03-27
Build, build, 2026-03-23, 2026-04-24
Launch, build, 2026-04-27,
```

view: plan as calendar by start to end
