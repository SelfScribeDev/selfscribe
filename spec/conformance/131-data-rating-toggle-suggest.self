~~~ selfscribe
use data
~~~
```data books as table sort stars desc
title, stars:rating, owned:toggle, shelf:suggest(fiction|poetry), score:rating(3)
Piranesi, 5, yes, fiction, 3
Ariel, ★★★★, no, poetry, 2
Middlemarch, 3, yes, classics, 9
```

view: books as form
