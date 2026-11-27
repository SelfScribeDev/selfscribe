~~~ selfscribe
# Built-in data template: Markdown plus typed data blocks and views over them
set  title  Data
use  markdown
block   ```data\ _ ... ```   -> data  info=_1  verbatim
line    view: _              -> view  verbatim
~~~
