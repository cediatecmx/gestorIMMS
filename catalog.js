const f=(label,pdf=false,url=null,hint=null)=>({label,pdf,url,hint});
const web={"Hacienda":"https://compranet.hacienda.gob.mx/web/login.html","IMSS":"http://www.imss.gob.mx/","mi vacuna":"https://mivacuna.salud.gob.mx/index.php",
 "declaranet":"https://declaranet.gob.mx/","gob":"https://www.gob.mx/","servicios digitales":"https://serviciosdigitales.imss.gob.mx/portal-ciudadano-web-externo/home",
 "sicavi":"http://sicavi.imss.gob.mx/capacitacion/","siag":"http://siag.imss.gob.mx/","ece":"http://ece.imss.gob.mx/ece","ssoadmin":"https://ssoadmin.imss.gob.mx/openam_10.0.0"};
module.exports={
 1:["FACHADA","NS_AR","NS_KIT SATELITAL","NS_AP","SPEEDTEST LAN","PANORAMICA_EQUIPOS_INTEGRADOS"].map(l=>f(l)),
 2:["ping 172.18.227.235","ping 172.25.174.254","ping 172.22.98.254","ping 172.24.29.254","tracert 11.254.170.254"].map(l=>f(l))
 .concat([f("ping IPICYT",false,null,"Usa la tercera IP del tracert")])
 .concat(Object.keys(web).map(k=>f("Página_"+k,false,web[k])))
 .concat([f("SPEEDTEST WIFI")])
 .concat(["Formato_de_implementación_IMSS_PDF","Formato_de_orden_de_servicio_UBIX_PDF","Formato_de_protocolo_de_pruebas_UBIX_PDF"].map(l=>f(l,true)))
};
