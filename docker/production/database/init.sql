\getenv username DB_USERNAME
\getenv password DB_PASSWORD
\getenv database DB_DATABASE

CREATE ROLE :"username" LOGIN PASSWORD :'password';
CREATE DATABASE :"database" OWNER :"username";
REVOKE CONNECT ON DATABASE :"database" FROM PUBLIC;
