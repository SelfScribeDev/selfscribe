~~~ selfscribe
line    !include _  -> include
inline  {{inc _}}   -> include
inline  *_*         -> em
scope s
inline  *_*         -> b
~~~
@scope s
!include ./100-include-inline-and-scope.part.self
@end
x {{inc ./100-include-inline-and-scope.part.self}} y
