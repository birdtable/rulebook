package page

import "html/template"

var t = template.Must(template.New("p").Parse("<html><body>{{.}}</body></html>"))
