~~~ selfscribe
# A shared notation: a ferry timetable written "STOP at TIME".
rewrite block ``` ferry ... ``` -> pre.ferry as ferry
  line   _ at _  ->  _2  _1
  first          ->  TIME   STOP
~~~
