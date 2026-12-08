const f=(label,pdf=false)=>({label,pdf});
module.exports={
 1:["FACHADA","NS_AR","NS_KIT SATELITAL","NS_AP","SPEEDTEST LAN","PANORAMICA_EQUIPOS_INTEGRADOS"].map(l=>f(l)),
 2:["ping 172.18.227.235","ping 172.25.174.254","ping 172.22.98.254","ping 172.24.29.254","tracert 11.254.170.254","ping IPICYT",
 "Página_Hacienda","Página_IMSS","Página_mi vacuna","Página_declaranet","Página_gob","Página_servicios digitales","Página_sicavi","Página_siag","Página_ece","Página_ssoadmin",
 "SPEEDTEST WIFI"].map(l=>f(l)).concat(["Formato_de_implementación_IMSS_PDF","Formato_de_orden_de_servicio_UBIX_PDF","Formato_de_protocolo_de_pruebas_UBIX_PDF"].map(l=>f(l,true)))
};
