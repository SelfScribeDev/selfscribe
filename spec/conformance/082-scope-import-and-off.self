~~~ selfscribe
use ./082-scope-import-and-off.base.self
scope quiet
use ./082-scope-import-and-off.more.self
off  **_**
~~~
**a** *b* ~~c~~
@scope quiet
**a** *b* ~~c~~
@end
@scope extra
**a** *b* ~~c~~
@end
