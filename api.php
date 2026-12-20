<?php

// Database connection details
$env = parse_ini_file('.env');
$db_host = $env["db_host"];
$db_port = $env["db_port"];
$db_name = $env["db_name"];
$db_user = $env["db_user"];
$db_password = $env["db_password"];

// Connect to the database
try {
  $conn = new PDO("mysql:host=$db_host;dbname=$db_name", $db_user, $db_password);
  $conn->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
} catch (PDOException $e) {
  echo "Connection failed: " . $e->getMessage();
  exit;
}

// Function to check if user already drew a name
function user_already_drawn($user_name, $conn) {
  $sql = "SELECT COUNT(*) FROM available_names WHERE name = ? and done = 1";
  $stmt = $conn->prepare($sql);
  $stmt->execute([$user_name]);
  return $stmt->fetchColumn() > 0;
}

// Function to get a random name (excluding the user's name and already drawn names)
function get_random_name($user_name, $conn) {
  $sql = "SELECT name FROM available_names WHERE name <> ? AND drawn = 0 ORDER BY RAND() LIMIT 1";
  $stmt = $conn->prepare($sql);
  $stmt->execute([$user_name]);
  return $stmt->fetchColumn();
}

// Check if request method is POST
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
  // Get request data
  $user_name = $_POST['user_name'];
  $password = $_POST['password'];

  // Validate password
  if ($password !== "urmom101") {
    echo json_encode(array("error" => "Incorrect password."));
    exit;
  }

  // Check if user already drawn
  if (user_already_drawn($user_name, $conn)) {
    echo json_encode(array("error" => "You can only draw once."));
    exit;
  }

  // Get a random name
  $random_name = get_random_name($user_name, $conn);

  // Mark name as drawn
  $sql = "update available_names SET drawn = 1 where name = ?";
  $stmt = $conn->prepare($sql);
  $stmt->execute([$random_name]);
  
  // Mark user as done
  $sql = "update available_names SET done = 1 where name = ?";
  $stmt = $conn->prepare($sql);
  $stmt->execute([$user_name]);

  // Respond with the random name
  echo json_encode(array("name" => $random_name));
} else {
  echo json_encode(array("error" => "Invalid request method."));
}
