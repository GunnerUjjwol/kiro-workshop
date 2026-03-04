#!/bin/bash

# Script to prepare Lambda deployment packages with dependencies
# This script creates individual deployment packages for each Lambda function
# with the required dependencies included

set -e

echo "Preparing Lambda deployment packages..."

# Create a temporary directory for the packages
TEMP_DIR="./dist/lambda-packages"
mkdir -p $TEMP_DIR

# Function to prepare a package for a specific Lambda function
prepare_package() {
    local function_path=$1
    local function_name=$(basename $function_path .js)
    local function_dir=$(dirname $function_path)
    local package_dir="$TEMP_DIR/$function_name"
    
    echo "Preparing package for $function_name..."
    
    # Create package directory
    mkdir -p $package_dir
    
    # Copy the function file
    cp $function_path $package_dir/
    
    # Copy the middleware file if it's an authenticated function
    if grep -q "withAuth" $function_path; then
        # Copy the middleware.js file directly to the package root
        cp ./src/common/middleware.js $package_dir/
        
        # Update the import path in the function file
        # This sed command replaces '../../common/middleware' with './middleware'
        sed -i '' "s|require('../../common/middleware')|require('./middleware')|g" $package_dir/$(basename $function_path)
    fi
    
    # Create a package.json file
    cat > $package_dir/package.json << EOF
{
  "name": "$function_name",
  "version": "1.0.0",
  "description": "Lambda function for $function_name",
  "main": "$(basename $function_path)",
  "dependencies": {
    "@aws-sdk/client-cognito-identity-provider": "^3.496.0",
    "@aws-sdk/client-dynamodb": "^3.496.0",
    "@aws-sdk/lib-dynamodb": "^3.496.0",
    "uuid": "^9.0.0"
  }
}
EOF
    
    # Install dependencies
    cd $package_dir
    npm install --production
    cd -
    
    # Create a zip file
    cd $package_dir
    zip -r ../$function_name.zip .
    cd -
    
    echo "Package for $function_name prepared successfully"
}

# Dynamically discover and prepare packages for all function directories
echo "Discovering function directories..."
for dir in ./src/functions/*/; do
    # Skip if not a directory
    [ -d "$dir" ] || continue
    
    dir_name=$(basename "$dir")
    echo "Processing $dir_name functions..."
    
    # Process all .js files in the directory (excluding test files)
    for func in "$dir"*.js; do
        # Skip if no .js files found or if it's a test file
        [ -f "$func" ] || continue
        [[ "$func" == *"test.js" ]] && continue
        [[ "$func" == *"spec.js" ]] && continue
        
        prepare_package "$func"
    done
done

echo "All Lambda packages prepared successfully in $TEMP_DIR"
